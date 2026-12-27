<!-- Compiled by `fel feature build` from cell_edit.feature.fel. Edit that file, not this page. -->

# Cell edit

What the user may put into a table cell, and which menu entries uDB offers for it.

## What is known

| Input | Values | Meaning |
|---|---|---|
| engine | mysql, postgres, sqlite |  |
| content | text, json, number, time, choice, binary, maybe_binary, other | What the column holds. `number` includes yes/no and MySQL BIT. `maybe_binary` is a SQLite column declared as BLOB: each row can hold text or bytes. `other` is a PostgreSQL type with its own text form, such as uuid or an array. |
| row | existing, new |  |
| empty | allowed, forbidden | Whether the column may be NULL. |
| key | part_of_key, ordinary | Whether the column is part of the primary key. |
| default | stated, none | Whether the column has a default value or counts up by itself. |

## What never happens

| Never | When |
|---|---|
| text replaces a binary value | content is binary and row is existing and typed_text is accepted |
| a menu offers text that cannot be saved | typed_text is refused and (set_empty is offered or load_file is offered) |
| NULL is offered where the database refuses it | set_null is offered and (empty is forbidden or key is part_of_key) |
| DEFAULT is offered for an existing SQLite row | engine is sqlite and row is existing and set_default is offered |
| the editor opens a value that is only a preview | content is binary or maybe_binary and large_editor is offered |

## Typed text

Whether text may be saved into the cell. The app and the database drivers both ask this.

Possible results: accepted, refused.

| Rule | When | Result | Why |
|---|---|---|---|
| Not binary | content is not binary | accepted | The app has the whole value. For `maybe_binary` the SQLite driver looks at the row itself and asks again. |
| Existing binary | content is binary and row is existing | refused | The app only has a short preview of a binary value. Saving it would replace the content. |
| New binary | content is binary and row is new and engine is mysql or sqlite | accepted | A new row has no content that could be lost. |
| New binary postgres | content is binary and row is new and engine is postgres | refused | PostgreSQL has always refused this in uDB. MySQL and SQLite accept it. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| the preview of a MySQL BLOB is never saved over the BLOB | engine is mysql, content is binary, row is existing | refused |

## Large editor

The entry Open in editor.

Possible results: offered, hidden.

| Rule | When | Result | Why |
|---|---|---|---|
| Long values | content is text or json or other | offered | These values can be long. |
| Short or binary | content is number or time or choice or binary or maybe_binary | hidden | The value is short, comes from a menu or is only a preview. |

## Set null

The entry NULL, in every menu.

Possible results: offered, hidden.

| Rule | When | Result | Why |
|---|---|---|---|
| Null fits | empty is allowed and key is ordinary | offered | The column may be empty. |
| Null forbidden | empty is forbidden | hidden | The database would refuse NULL. |
| Null in key | key is part_of_key | hidden | A row is found by its key, so the key is never empty. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| a NOT NULL column never offers NULL | empty is forbidden | hidden |

## Set default

The entry DEFAULT.

Possible results: offered, hidden.

| Rule | When | Result | Why |
|---|---|---|---|
| Default exists | default is stated or empty is allowed | offered | The column has a default. Without a stated one it is NULL. |
| No default | default is none and empty is forbidden | hidden | There is no default to use. |
| Sqlite existing row (wins over: Default exists) | engine is sqlite and row is existing | hidden | SQLite cannot set an existing value back to its default. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| a binary PostgreSQL column can go back to its default | engine is postgres, content is binary, row is existing, default is stated | offered |

## Set empty

The entry EMPTY, an empty text.

Possible results: offered, hidden.

| Rule | When | Result | Why |
|---|---|---|---|
| Empty text | typed_text is accepted and content is text or binary or maybe_binary | offered | An empty text is a valid value here. |
| Empty json sqlite | content is json and engine is sqlite | offered | SQLite takes any text in a JSON column. |
| Empty json | content is json and engine is mysql or postgres | hidden | An empty text is not valid JSON, so the database would refuse it. |
| Empty makes no sense | content is number or time or choice or other | hidden | An empty text is not a value of this type. |
| Empty binary | typed_text is refused | hidden | Text cannot be saved into this cell. |

## Load file

The entry Load from file.

Possible results: offered, hidden.

| Rule | When | Result | Why |
|---|---|---|---|
| File as text | typed_text is accepted and content is text or json or other or binary or maybe_binary | offered | The text of the file becomes the value. |
| File makes no sense | content is number or time or choice | hidden | These values are short or come from a menu. |
| File binary | typed_text is refused | hidden | Text cannot be saved into this cell. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| a uuid column takes a file but not an empty text | engine is postgres, content is other, row is existing | offered |
