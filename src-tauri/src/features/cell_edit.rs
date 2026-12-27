// Compiled by `fel feature build` from cell_edit.feature.fel. Edit the feature, not this file.

//! What the user may put into a table cell, and which menu entries uDB offers for it.

pub use super::app::{Engine};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Content {
    Text,
    Json,
    Number,
    Time,
    Choice,
    Binary,
    MaybeBinary,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Row {
    Existing,
    New,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Empty {
    Allowed,
    Forbidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Key {
    PartOfKey,
    Ordinary,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Default {
    Stated,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TypedText {
    Accepted,
    Refused,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LargeEditor {
    Offered,
    Hidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SetNull {
    Offered,
    Hidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SetDefault {
    Offered,
    Hidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SetEmpty {
    Offered,
    Hidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoadFile {
    Offered,
    Hidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TypedTextInput {
    pub engine: Engine,
    pub content: Content,
    pub row: Row,
}

impl TypedTextInput {
    pub fn typed_text(&self) -> TypedText {
        match (self.engine, self.content, self.row) {
            // not_binary: The app has the whole value. For `maybe_binary` the SQLite driver looks at the row itself and asks again.
            (_, Content::Text | Content::Json | Content::Number | Content::Time | Content::Choice | Content::MaybeBinary | Content::Other, _) => TypedText::Accepted,
            // existing_binary: The app only has a short preview of a binary value. Saving it would replace the content.
            (_, Content::Binary, Row::Existing) => TypedText::Refused,
            // new_binary: A new row has no content that could be lost.
            (Engine::Mysql | Engine::Sqlite, Content::Binary, Row::New) => TypedText::Accepted,
            // new_binary_postgres: PostgreSQL has always refused this in uDB. MySQL and SQLite accept it.
            (Engine::Postgres, Content::Binary, Row::New) => TypedText::Refused,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LargeEditorInput {
    pub content: Content,
}

impl LargeEditorInput {
    pub fn large_editor(&self) -> LargeEditor {
        match self.content {
            // long_values: These values can be long.
            Content::Text | Content::Json | Content::Other => LargeEditor::Offered,
            // short_or_binary: The value is short, comes from a menu or is only a preview.
            Content::Number | Content::Time | Content::Choice | Content::Binary | Content::MaybeBinary => LargeEditor::Hidden,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SetNullInput {
    pub empty: Empty,
    pub key: Key,
}

impl SetNullInput {
    pub fn set_null(&self) -> SetNull {
        // several rules may apply, and the first one decides
        #[allow(unreachable_patterns)]
        match (self.empty, self.key) {
            // null_fits: The column may be empty.
            (Empty::Allowed, Key::Ordinary) => SetNull::Offered,
            // null_forbidden: The database would refuse NULL.
            (Empty::Forbidden, _) => SetNull::Hidden,
            // null_in_key: A row is found by its key, so the key is never empty.
            (_, Key::PartOfKey) => SetNull::Hidden,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SetDefaultInput {
    pub engine: Engine,
    pub row: Row,
    pub empty: Empty,
    pub default: Default,
}

impl SetDefaultInput {
    pub fn set_default(&self) -> SetDefault {
        // several rules may apply, and the first one decides
        #[allow(unreachable_patterns)]
        match (self.engine, self.row, self.empty, self.default) {
            // no_default: There is no default to use.
            (_, _, Empty::Forbidden, Default::None) => SetDefault::Hidden,
            // sqlite_existing_row: SQLite cannot set an existing value back to its default.
            (Engine::Sqlite, Row::Existing, _, _) => SetDefault::Hidden,
            // default_exists: The column has a default. Without a stated one it is NULL.
            (_, _, _, Default::Stated)
            | (_, _, Empty::Allowed, _) => SetDefault::Offered,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SetEmptyInput {
    pub engine: Engine,
    pub content: Content,
    pub row: Row,
}

impl SetEmptyInput {
    pub fn set_empty(&self) -> SetEmpty {
        let typed_text = TypedTextInput { engine: self.engine, content: self.content, row: self.row }.typed_text();
        // several rules may apply, and the first one decides
        #[allow(unreachable_patterns)]
        match (self.engine, self.content, typed_text) {
            // empty_text: An empty text is a valid value here.
            (_, Content::Text | Content::Binary | Content::MaybeBinary, TypedText::Accepted) => SetEmpty::Offered,
            // empty_json_sqlite: SQLite takes any text in a JSON column.
            (Engine::Sqlite, Content::Json, _) => SetEmpty::Offered,
            // empty_json: An empty text is not valid JSON, so the database would refuse it.
            (Engine::Mysql | Engine::Postgres, Content::Json, _) => SetEmpty::Hidden,
            // empty_makes_no_sense: An empty text is not a value of this type.
            (_, Content::Number | Content::Time | Content::Choice | Content::Other, _) => SetEmpty::Hidden,
            // empty_binary: Text cannot be saved into this cell.
            (_, _, TypedText::Refused) => SetEmpty::Hidden,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LoadFileInput {
    pub engine: Engine,
    pub content: Content,
    pub row: Row,
}

impl LoadFileInput {
    pub fn load_file(&self) -> LoadFile {
        let typed_text = TypedTextInput { engine: self.engine, content: self.content, row: self.row }.typed_text();
        // several rules may apply, and the first one decides
        #[allow(unreachable_patterns)]
        match (self.content, typed_text) {
            // file_as_text: The text of the file becomes the value.
            (Content::Text | Content::Json | Content::Binary | Content::MaybeBinary | Content::Other, TypedText::Accepted) => LoadFile::Offered,
            // file_makes_no_sense: These values are short or come from a menu.
            (Content::Number | Content::Time | Content::Choice, _) => LoadFile::Hidden,
            // file_binary: Text cannot be saved into this cell.
            (_, TypedText::Refused) => LoadFile::Hidden,
        }
    }
}
