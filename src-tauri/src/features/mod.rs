//! Business rules compiled from `features/*.fel`. The app's own types are translated here and by
//! the callers; the decisions themselves live in the `.fel` files.

use crate::model;

#[rustfmt::skip]
pub mod ai_access;
#[rustfmt::skip]
pub mod app;
#[rustfmt::skip]
pub mod production_writes;

impl From<model::Environment> for app::Environment {
    fn from(e: model::Environment) -> Self {
        match e {
            model::Environment::Local => Self::Local,
            model::Environment::Dev => Self::Dev,
            model::Environment::Staging => Self::Staging,
            model::Environment::Prod => Self::Prod,
        }
    }
}
