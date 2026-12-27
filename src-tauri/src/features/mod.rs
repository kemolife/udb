//! Business rules compiled from `features/*.fel`. The app's own types are translated here and by
//! the callers; the decisions themselves live in the `.fel` files.

use crate::model;

#[rustfmt::skip]
pub mod ai_access;
#[rustfmt::skip]
pub mod ai_system_data;
#[rustfmt::skip]
pub mod app;
#[rustfmt::skip]
pub mod cell_edit;
#[rustfmt::skip]
pub mod production_writes;

/// Whether text may be saved into a binary cell. NULL, keywords and numbers are not text.
pub fn binary_takes_text(engine: app::Engine, row: cell_edit::Row) -> bool {
    let cell = cell_edit::TypedTextInput { engine, content: cell_edit::Content::Binary, row };
    cell.typed_text() == cell_edit::TypedText::Accepted
}

impl From<model::Engine> for app::Engine {
    fn from(e: model::Engine) -> Self {
        match e {
            model::Engine::Mysql => Self::Mysql,
            model::Engine::Postgres => Self::Postgres,
            model::Engine::Sqlite => Self::Sqlite,
        }
    }
}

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
