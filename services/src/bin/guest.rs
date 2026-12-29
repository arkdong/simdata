//! SimData's guest service: the one door out of a world's machine.
//!
//! Programs in the machine take it for the model's API: they are given `ANTHROPIC_BASE_URL` and
//! their own name as the API key, and need no change. The world's engine says here when a step
//! begins and who is asked in it, and asks once a step what changes in the world.
//!
//! A machine started from a point is a new machine: it has another address, and every
//! connection it inherited is dead. Programs in it must not notice. So a question is answered to
//! the program only once, and until then it is this service that asks, and asks again after the
//! worker has said that the machine was started from a point.

use std::collections::{BTreeMap, HashMap};
use std::error::Error;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::extract::{DefaultBodyLimit, State};
use axum::http::{HeaderMap, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use serde::Deserialize;
use simdata_services::{Answer, Call, WORLD};
use tokio::net::{TcpListener, UnixListener};
use tokio::sync::watch;
use tokio_stream::wrappers::UnixListenerStream;
use tonic::{Request, Status};

mod init {
    tonic::include_proto!("virtax.init");
}
use init::guest_server::{Guest, GuestServer};

const LISTEN: &str = "127.0.0.1:4141";

#[derive(Default, Clone, Deserialize)]
struct Step {
    step: u32,
    asks: Vec<String>,
    #[serde(skip)]
    asked: HashMap<String, u32>,
}

/// Where to ask, and how often this memory has woken up as another machine.
#[derive(Default, Clone)]
struct Place {
    gateway: String,
    lives: u64,
}

#[derive(Clone)]
struct Door {
    step: Arc<Mutex<Step>>,
    place: watch::Sender<Place>,
}

impl Door {
    /// Sends a request to the gateway until it is answered.
    async fn send(&self, path: &str, body: &impl serde::Serialize) -> Answer {
        let mut place = self.place.subscribe();
        loop {
            let gateway = place.borrow_and_update().gateway.clone();
            // A client of its own for each try: no connection outlives the machine that made it.
            let asking = reqwest::Client::new()
                .post(format!("{gateway}{path}"))
                .json(body)
                .send();
            tokio::select! {
                sent = asking => match sent {
                    Ok(answer) if answer.status().is_success() => {
                        if let Ok(answer) = answer.json().await {
                            return answer;
                        }
                    }
                    Ok(refused) => eprintln!("the gateway refuses {path}: {}", refused.status()),
                    Err(error) => eprintln!("the gateway does not answer {path}: {error}"),
                },
                _ = place.changed() => continue,
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    }

    async fn ask(&self, who: String, path: String, headers: BTreeMap<String, String>, body: String) -> Response {
        let call = {
            let mut step = self.step.lock().unwrap();
            let asked = step.asked.entry(who.clone()).or_default();
            let n = std::mem::replace(asked, *asked + 1);
            Call { step: step.step, who, n, asks: step.asks.clone(), path, headers, body }
        };
        let answer = self.send("/ask", &call).await;
        let status = StatusCode::from_u16(answer.status).unwrap_or(StatusCode::BAD_GATEWAY);
        (status, [(header::CONTENT_TYPE, answer.content_type)], answer.body).into_response()
    }
}

/// A step begins, and these participants are asked in it.
async fn step(State(door): State<Door>, Json(mut next): Json<Step>) {
    next.asks.push(WORLD.into());
    *door.step.lock().unwrap() = next;
}

/// The engine asks what changes in the world. What it sends says where the world stands.
async fn world(State(door): State<Door>, body: String) -> Response {
    door.ask(WORLD.into(), "/world".into(), BTreeMap::new(), body).await
}

/// A participant asks a model. Its API key is its name.
async fn model(State(door): State<Door>, uri: Uri, headers: HeaderMap, body: String) -> Response {
    let text = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
    let bearer = || text("authorization").and_then(|value| value.strip_prefix("Bearer "));
    let Some(who) = text("x-api-key").or_else(bearer).map(String::from) else {
        return (StatusCode::UNAUTHORIZED, "the API key is the participant's name").into_response();
    };
    let kept = ["anthropic-version", "anthropic-beta"]
        .into_iter()
        .filter_map(|name| Some((name.to_string(), text(name)?.to_string())))
        .collect();
    let path = uri.path_and_query().map_or(uri.path(), |path| path.as_str()).to_string();
    door.ask(who, path, kept, body).await
}

/// The world is over, or it says why it cannot go on.
async fn end(State(door): State<Door>, Json(failed): Json<Option<String>>) {
    door.send("/end", &failed).await;
}

#[tonic::async_trait]
impl Guest for Door {
    async fn configure(
        &self,
        request: Request<init::ConfigureRequest>,
    ) -> Result<tonic::Response<init::ConfigureAnswer>, Status> {
        #[derive(Deserialize)]
        struct Config {
            gateway: String,
        }
        let config: Config = serde_json::from_str(&request.into_inner().config)
            .map_err(|error| Status::invalid_argument(format!("the config: {error}")))?;
        self.place.send_if_modified(|place| {
            let moved = place.gateway != config.gateway;
            place.gateway = config.gateway;
            moved
        });
        Ok(tonic::Response::new(init::ConfigureAnswer { configured: true }))
    }

    async fn hook(
        &self,
        request: Request<init::HookRequest>,
    ) -> Result<tonic::Response<init::HookAnswer>, Status> {
        if request.into_inner().moment() == init::Hook::AfterStartFromPoint {
            self.place.send_modify(|place| place.lives += 1);
        }
        Ok(tonic::Response::new(init::HookAnswer { done: true }))
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let socket = std::env::args().next_back().unwrap_or_default();
    let door = Door { step: Arc::default(), place: watch::Sender::new(Place::default()) };

    let programs = Router::new()
        .route("/step", post(step))
        .route("/world", post(world))
        .route("/end", post(end))
        .route("/v1/{*path}", post(model))
        .layer(DefaultBodyLimit::max(64 << 20))
        .with_state(door.clone());
    let programs = axum::serve(TcpListener::bind(LISTEN).await?, programs).into_future();

    let _ = std::fs::remove_file(&socket);
    let init = tonic::transport::Server::builder()
        .add_service(GuestServer::new(door))
        .serve_with_incoming(UnixListenerStream::new(UnixListener::bind(&socket)?));

    tokio::select! {
        ended = programs => ended?,
        ended = init => ended?,
    }
    Ok(())
}
