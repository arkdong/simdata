//! SimData's gateway: a Virtax host service, and where every question of a world goes.
//!
//! Everything a world is told from outside comes through here: the answers of the model that
//! its participants ask and, once a step, what changes in the world itself. The gateway asks
//! the worker which machine is calling, and the machine's labels say which branch of which
//! family that is. So when a frozen world is copied and every copy sends its waiting questions
//! again, each copy can be told something else.
//!
//! An answer belongs to its question. The first branch to ask has the model asked; every later
//! branch that asks the same thing at the same place is given the same answer. What differs
//! between two branches therefore comes from the changes they were given, and from nothing else.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::error::Error;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::Body;
use axum::extract::{ConnectInfo, DefaultBodyLimit, Path, Request, State};
use axum::http::StatusCode;
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use simdata_services::{Answer, Call, WORLD};
use tokio::net::TcpListener;
use tokio::sync::{OnceCell, broadcast, watch};
use tokio_stream::wrappers::BroadcastStream;
use tonic::Code;
use tonic::transport::{Channel, Endpoint};
use virtax_cluster_proto::{Placed, WhoIsRequest, hosted_client::HostedClient};

const FAMILY: &str = "simdata/family";
const BRANCH: &str = "simdata/branch";

/// Where the model is.
#[derive(Clone, Deserialize)]
struct Upstream {
    url: String,
    key: String,
}

/// What one branch is told instead of what its parent was told: another answer, or another
/// draw of the model's.
#[derive(Clone, Deserialize)]
struct Change {
    step: u32,
    who: String,
    #[serde(default)]
    n: u32,
    answer: Option<Answer>,
    #[serde(default)]
    draw: u32,
}

#[derive(Default, Deserialize)]
struct Plan {
    #[serde(default)]
    changes: Vec<Change>,
    /// Told only what is on record: the model is not asked for this branch.
    #[serde(default)]
    replay: bool,
    /// The steps at which nobody in the branch is answered until the controller says so.
    #[serde(default)]
    hold: BTreeSet<u32>,
}

/// A question, and its answer once there is one: a line of a branch's log, and of the record that
/// a later run can be answered from.
#[derive(Clone, Serialize, Deserialize)]
struct Asked {
    step: u32,
    who: String,
    n: u32,
    /// How often the model had been asked this very question before.
    draw: u32,
    path: String,
    question: String,
    answer: Option<Answer>,
    from: From,
}

/// Where an answer comes from.
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum From {
    /// The model, asked by this branch or by the first one that had the same question.
    Model,
    /// The branch's own change.
    Change,
    /// Nobody: nothing changes in the world at this step.
    Nothing,
}

impl Asked {
    fn key(&self) -> String {
        let Self { step, who, n, draw, path, question, .. } = self;
        let place = format!("{step}\n{who}\n{n}\n{draw}\n{path}\n{question}");
        format!("{:x}", Sha256::digest(place))
    }
}

#[derive(Default, Serialize)]
struct Progress {
    held: BTreeSet<u32>,
    #[serde(skip)]
    asks: BTreeMap<u32, Vec<String>>,
    #[serde(serialize_with = "values")]
    asked: BTreeMap<(u32, String, u32), Asked>,
    ended: bool,
    failed: Option<String>,
}

fn values<S: serde::Serializer>(asked: &BTreeMap<(u32, String, u32), Asked>, to: S) -> Result<S::Ok, S::Error> {
    to.collect_seq(asked.values())
}

impl Progress {
    /// Everyone who asks in the step has asked, and every answer is here.
    fn waits_at(&self, step: u32) -> bool {
        self.asks.get(&step).is_some_and(|asks| {
            asks.iter().all(|who| {
                let asked = self.asked.get(&(step, who.clone(), 0));
                asked.is_some_and(|asked| asked.answer.is_some())
            })
        })
    }

    fn over(&self) -> bool {
        self.ended || self.failed.is_some()
    }
}

struct Branch {
    name: String,
    changes: Vec<Change>,
    replay: bool,
    progress: watch::Sender<Progress>,
}

struct Family {
    upstream: Option<Upstream>,
    /// The model's answers, each under its question's key.
    record: Mutex<HashMap<String, Arc<OnceCell<Answer>>>>,
    branches: Mutex<HashMap<String, Arc<Branch>>>,
    /// Every question once it has its answer, for whoever watches.
    news: broadcast::Sender<String>,
}

#[derive(Clone)]
struct Gateway {
    worker: HostedClient<Channel>,
    model: reqwest::Client,
    families: Arc<Mutex<HashMap<String, Arc<Family>>>>,
}

struct Refused(StatusCode, String);

impl IntoResponse for Refused {
    fn into_response(self) -> Response {
        (self.0, self.1).into_response()
    }
}

fn no_such(what: &str) -> Refused {
    Refused(StatusCode::NOT_FOUND, format!("no such {what}"))
}

impl Gateway {
    /// The machine that has the address, if one has.
    async fn who_is(&self, address: SocketAddr) -> Result<Option<Placed>, Refused> {
        let asked = WhoIsRequest { address: address.ip().to_string() };
        match self.worker.clone().who_is(asked).await {
            Ok(machine) => Ok(Some(machine.into_inner())),
            Err(status) if status.code() == Code::NotFound => Ok(None),
            Err(status) => Err(Refused(StatusCode::BAD_GATEWAY, format!("the worker: {status}"))),
        }
    }

    fn family(&self, name: &str) -> Result<Arc<Family>, Refused> {
        self.families.lock().unwrap().get(name).cloned().ok_or_else(|| no_such("family"))
    }

    fn branch(&self, family: &str, name: &str) -> Result<Arc<Branch>, Refused> {
        let family = self.family(family)?;
        let branches = family.branches.lock().unwrap();
        branches.get(name).cloned().ok_or_else(|| no_such("branch"))
    }

    /// The family and the branch that the calling machine is labelled with.
    async fn caller(&self, address: SocketAddr) -> Result<(Arc<Family>, Arc<Branch>), Refused> {
        let machine = self.who_is(address).await?.ok_or_else(|| no_such("machine"))?;
        let label = |name| machine.labels.get(name).map(String::as_str).unwrap_or_default();
        Ok((self.family(label(FAMILY))?, self.branch(label(FAMILY), label(BRANCH))?))
    }

    /// Asks the model until it answers. That it was busy or away is not part of any history, and
    /// there is none when it refuses the request itself, as it does for a wrong key.
    async fn ask_model(&self, upstream: &Upstream, path: &str, headers: &BTreeMap<String, String>, question: &str) -> Result<Answer, String> {
        let mut pause = Duration::from_millis(250);
        loop {
            let mut request = self
                .model
                .post(format!("{}{path}", upstream.url))
                .header("content-type", "application/json")
                .header("x-api-key", &upstream.key)
                .body(question.to_string());
            for (name, value) in headers {
                request = request.header(name, value);
            }
            match request.send().await {
                Ok(answer) if answer.status().is_success() => {
                    let status = answer.status().as_u16();
                    let kind = answer.headers().get("content-type").and_then(|kind| kind.to_str().ok());
                    let content_type = kind.unwrap_or("application/json").to_string();
                    if let Ok(body) = answer.text().await {
                        return Ok(Answer { status, content_type, body });
                    }
                }
                Ok(refused) if matches!(refused.status().as_u16(), 400..=407 | 410..=428) => {
                    let status = refused.status();
                    return Err(format!("the model answers {status}: {}", refused.text().await.unwrap_or_default()));
                }
                Ok(busy) => eprintln!("the model answers {}", busy.status()),
                Err(error) => eprintln!("the model does not answer: {error}"),
            }
            tokio::time::sleep(pause).await;
            pause = (pause * 2).min(Duration::from_secs(30));
        }
    }
}

impl Family {
    /// The answer on record, or the model's, which is then on record.
    async fn answer(&self, gateway: &Gateway, replay: bool, asked: &Asked, headers: &BTreeMap<String, String>) -> Result<Answer, String> {
        let kept = self.record.lock().unwrap().entry(asked.key()).or_default().clone();
        let answer = kept.get_or_try_init(async || {
            let missing = || format!("step {}: {} asks something that is not on record", asked.step, asked.who);
            let upstream = self.upstream.as_ref().filter(|_| !replay).ok_or_else(missing)?;
            gateway.ask_model(upstream, &asked.path, headers, &asked.question).await
        });
        Ok(answer.await?.clone())
    }

    fn tell(&self, branch: &Branch, asked: &Asked) {
        #[derive(Serialize)]
        struct News<'a> {
            branch: &'a str,
            #[serde(flatten)]
            asked: &'a Asked,
        }
        if self.news.receiver_count() > 0 {
            let news = serde_json::to_string(&News { branch: &branch.name, asked }).unwrap();
            let _ = self.news.send(news + "\n");
        }
    }
}

/// A question from a world.
async fn ask(
    State(gateway): State<Gateway>,
    ConnectInfo(address): ConnectInfo<SocketAddr>,
    Json(call): Json<Call>,
) -> Result<Json<Answer>, Refused> {
    let (family, branch) = gateway.caller(address).await?;
    let change = branch.changes.iter().find(|change| (change.step, &change.who, change.n) == (call.step, &call.who, call.n));
    let instead = change.and_then(|change| change.answer.clone());
    let nothing = || Answer { status: 200, content_type: "application/json".into(), body: "{}".into() };
    let (from, told) = match instead {
        Some(answer) => (From::Change, Some(answer)),
        None if call.who == WORLD => (From::Nothing, Some(nothing())),
        None => (From::Model, None),
    };
    let place = (call.step, call.who.clone(), call.n);
    let mut asked = Asked {
        step: call.step,
        who: call.who,
        n: call.n,
        draw: change.map_or(0, |change| change.draw),
        path: call.path,
        question: call.body,
        answer: None,
        from,
    };
    branch.progress.send_modify(|progress| {
        progress.asks.insert(asked.step, call.asks);
        progress.asked.insert(place.clone(), asked.clone());
    });

    let answered = match told {
        Some(answer) => Ok(answer),
        None => family.answer(&gateway, branch.replay, &asked, &call.headers).await,
    };
    let Ok(answer) = answered.map_err(|failed| {
        branch.progress.send_modify(|progress| progress.failed = Some(failed));
    }) else {
        // The world goes no further. The controller hears why.
        return std::future::pending().await;
    };
    asked.answer = Some(answer.clone());
    family.tell(&branch, &asked);
    branch.progress.send_modify(|progress| {
        progress.asked.insert(place, asked);
    });
    let mut progress = branch.progress.subscribe();
    let _ = progress.wait_for(|progress| !progress.held.contains(&call.step)).await;
    Ok(Json(answer))
}

/// A world says that it is over, or why it could not go on.
async fn end(
    State(gateway): State<Gateway>,
    ConnectInfo(address): ConnectInfo<SocketAddr>,
    Json(failed): Json<Option<String>>,
) -> Result<Json<Answer>, Refused> {
    let (_, branch) = gateway.caller(address).await?;
    branch.progress.send_modify(|progress| {
        progress.ended = true;
        progress.failed = failed;
    });
    Ok(Json(Answer { status: 200, content_type: "text/plain".into(), body: String::new() }))
}

#[derive(Deserialize)]
struct NewFamily {
    upstream: Option<Upstream>,
    #[serde(default)]
    record: Vec<Asked>,
}

async fn put_family(State(gateway): State<Gateway>, Path(name): Path<String>, Json(new): Json<NewFamily>) {
    let record = new.record.into_iter().filter(|kept| kept.from == From::Model);
    let record = record.map(|kept| (kept.key(), Arc::new(OnceCell::new_with(kept.answer))));
    let family = Family {
        upstream: new.upstream,
        record: Mutex::new(record.collect()),
        branches: Mutex::default(),
        news: broadcast::Sender::new(4096),
    };
    gateway.families.lock().unwrap().insert(name, Arc::new(family));
}

async fn delete_family(State(gateway): State<Gateway>, Path(name): Path<String>) {
    gateway.families.lock().unwrap().remove(&name);
}

async fn put_branch(
    State(gateway): State<Gateway>,
    Path((family, name)): Path<(String, String)>,
    Json(plan): Json<Plan>,
) -> Result<(), Refused> {
    let progress = Progress { held: plan.hold, ..Progress::default() };
    let branch = Branch { name: name.clone(), changes: plan.changes, replay: plan.replay, progress: watch::Sender::new(progress) };
    gateway.family(&family)?.branches.lock().unwrap().insert(name, Arc::new(branch));
    Ok(())
}

async fn delete_branch(State(gateway): State<Gateway>, Path((family, name)): Path<(String, String)>) -> Result<(), Refused> {
    gateway.family(&family)?.branches.lock().unwrap().remove(&name);
    Ok(())
}

/// Answers once the branch is over or, when a step is named, once everyone in it waits.
async fn wait(branch: &Branch, step: Option<u32>) -> Result<Response, Refused> {
    let mut progress = branch.progress.subscribe();
    let there = progress.wait_for(|now| now.over() || step.is_some_and(|step| now.waits_at(step))).await;
    let now = there.map_err(|_| no_such("branch"))?;
    Ok(Json(&*now).into_response())
}

async fn waits_at(
    State(gateway): State<Gateway>,
    Path((family, branch, step)): Path<(String, String, u32)>,
) -> Result<Response, Refused> {
    wait(&*gateway.branch(&family, &branch)?, Some(step)).await
}

async fn ends(
    State(gateway): State<Gateway>,
    Path((family, branch)): Path<(String, String)>,
) -> Result<Response, Refused> {
    wait(&*gateway.branch(&family, &branch)?, None).await
}

async fn release(
    State(gateway): State<Gateway>,
    Path((family, branch, step)): Path<(String, String, u32)>,
) -> Result<(), Refused> {
    let branch = gateway.branch(&family, &branch)?;
    branch.progress.send_modify(|progress| {
        progress.held.remove(&step);
    });
    Ok(())
}

/// All that is asked and answered in the family from now on, a line each.
async fn watch_family(State(gateway): State<Gateway>, Path(family): Path<String>) -> Result<Body, Refused> {
    let news = gateway.family(&family)?.news.subscribe();
    Ok(Body::from_stream(BroadcastStream::new(news)))
}

/// Families are for the controller on the server. No machine may read or change one.
async fn no_machine(
    State(gateway): State<Gateway>,
    ConnectInfo(address): ConnectInfo<SocketAddr>,
    request: Request,
    next: Next,
) -> Result<Response, Refused> {
    match gateway.who_is(address).await? {
        Some(machine) => Err(Refused(StatusCode::FORBIDDEN, format!("not for {}", machine.name))),
        None => Ok(next.run(request).await),
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let given = |name: &str| {
        let found = std::env::args().find_map(|arg| arg.strip_prefix(name).map(String::from));
        found.ok_or_else(|| format!("a worker starts this with {name}"))
    };
    let worker = Endpoint::from_shared(format!("unix://{}", given("--worker=")?))?.connect_lazy();
    let gateway = Gateway {
        worker: HostedClient::new(worker),
        model: reqwest::Client::builder().timeout(Duration::from_secs(600)).build()?,
        families: Arc::default(),
    };
    let families = Router::new()
        .route("/families/{family}", put(put_family).delete(delete_family))
        .route("/families/{family}/watch", get(watch_family))
        .route("/families/{family}/branches/{branch}", put(put_branch).delete(delete_branch))
        .route("/families/{family}/branches/{branch}/waits/{step}", get(waits_at))
        .route("/families/{family}/branches/{branch}/ends", get(ends))
        .route("/families/{family}/branches/{branch}/hold/{step}", delete(release))
        .layer(middleware::from_fn_with_state(gateway.clone(), no_machine));
    let app = Router::new()
        .route("/ask", post(ask))
        .route("/end", post(end))
        .merge(families)
        .layer(DefaultBodyLimit::max(256 << 20))
        .with_state(gateway)
        .into_make_service_with_connect_info::<SocketAddr>();
    let listener = TcpListener::bind((given("--listen=")?, 80)).await?;
    println!("the gateway listens on {}", listener.local_addr()?);
    axum::serve(listener, app).await?;
    Ok(())
}
