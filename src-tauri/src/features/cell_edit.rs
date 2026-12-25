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
        // not_binary: The app has the whole value. For `maybe_binary` the SQLite driver looks at the row itself and asks again.
        if self.content != Content::Binary {
            return TypedText::Accepted;
        }
        // existing_binary: The app only has a short preview of a binary value. Saving it would replace the content.
        if self.content == Content::Binary && self.row == Row::Existing {
            return TypedText::Refused;
        }
        // new_binary: A new row has no content that could be lost.
        if self.content == Content::Binary && self.row == Row::New && (self.engine == Engine::Mysql || self.engine == Engine::Sqlite) {
            return TypedText::Accepted;
        }
        // new_binary_postgres: PostgreSQL has always refused this in uDB. MySQL and SQLite accept it.
        TypedText::Refused
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LargeEditorInput {
    pub content: Content,
}

impl LargeEditorInput {
    pub fn large_editor(&self) -> LargeEditor {
        // long_values: These values can be long.
        if self.content == Content::Text || self.content == Content::Json || self.content == Content::Other {
            return LargeEditor::Offered;
        }
        // short_or_binary: The value is short, comes from a menu or is only a preview.
        LargeEditor::Hidden
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SetNullInput {
    pub empty: Empty,
    pub key: Key,
}

impl SetNullInput {
    pub fn set_null(&self) -> SetNull {
        // null_fits: The column may be empty.
        if self.empty == Empty::Allowed && self.key == Key::Ordinary {
            return SetNull::Offered;
        }
        // null_forbidden: The database would refuse NULL.
        if self.empty == Empty::Forbidden {
            return SetNull::Hidden;
        }
        // null_in_key: A row is found by its key, so the key is never empty.
        SetNull::Hidden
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
        // no_default: There is no default to use.
        if self.default == Default::None && self.empty == Empty::Forbidden {
            return SetDefault::Hidden;
        }
        // sqlite_existing_row: SQLite cannot set an existing value back to its default.
        if self.engine == Engine::Sqlite && self.row == Row::Existing {
            return SetDefault::Hidden;
        }
        // default_exists: The column has a default. Without a stated one it is NULL.
        SetDefault::Offered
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
        // empty_text: An empty text is a valid value here.
        if typed_text == TypedText::Accepted && (self.content == Content::Text || self.content == Content::Binary || self.content == Content::MaybeBinary) {
            return SetEmpty::Offered;
        }
        // empty_json_sqlite: SQLite takes any text in a JSON column.
        if self.content == Content::Json && self.engine == Engine::Sqlite {
            return SetEmpty::Offered;
        }
        // empty_json: An empty text is not valid JSON, so the database would refuse it.
        if self.content == Content::Json && (self.engine == Engine::Mysql || self.engine == Engine::Postgres) {
            return SetEmpty::Hidden;
        }
        // empty_makes_no_sense: An empty text is not a value of this type.
        if self.content == Content::Number || self.content == Content::Time || self.content == Content::Choice || self.content == Content::Other {
            return SetEmpty::Hidden;
        }
        // empty_binary: Text cannot be saved into this cell.
        SetEmpty::Hidden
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
        // file_as_text: The text of the file becomes the value.
        if typed_text == TypedText::Accepted && (self.content == Content::Text || self.content == Content::Json || self.content == Content::Other || self.content == Content::Binary || self.content == Content::MaybeBinary) {
            return LoadFile::Offered;
        }
        // file_makes_no_sense: These values are short or come from a menu.
        if self.content == Content::Number || self.content == Content::Time || self.content == Content::Choice {
            return LoadFile::Hidden;
        }
        // file_binary: Text cannot be saved into this cell.
        LoadFile::Hidden
    }
}
