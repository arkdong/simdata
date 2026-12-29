//! What the guest service says to the gateway.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// The participant that asks for the world itself, once a step: "what changes now?"
pub const WORLD: &str = "world";

/// One question on its way out of a world. A copy of the world sends it again under the same
/// step, name and number, so the gateway can tell that it is the same question.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Call {
    pub step: u32,
    pub who: String,
    /// Counts this participant's questions within the step.
    pub n: u32,
    /// Everyone who asks something in this step.
    pub asks: Vec<String>,
    pub path: String,
    pub headers: BTreeMap<String, String>,
    pub body: String,
}

/// What came back, whole: a participant sees the model's own answer.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Answer {
    pub status: u16,
    pub content_type: String,
    pub body: String,
}
