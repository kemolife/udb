pub mod mysql;
pub mod postgres;
pub mod sqlite;

use crate::features::{app, cell_edit};

/// Whether text may be saved into a binary cell. NULL, keywords and numbers are not text.
pub fn binary_takes_text(engine: app::Engine, row: cell_edit::Row) -> bool {
    let cell = cell_edit::TypedTextInput { engine, content: cell_edit::Content::Binary, row };
    cell.typed_text() == cell_edit::TypedText::Accepted
}
