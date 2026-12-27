<!-- Compiled by `fel feature build` from table_editing.feature.fel. Edit that file, not this page. -->

# Table editing

When the rows of an open table can be edited, and what the user reads if they cannot.

## What is known

| Input | Values | Meaning |
|---|---|---|
| kind | table, view |  |
| key | complete, missing, unknown | The primary key. `complete`: the loaded rows contain all of it. `unknown`: the rows or the structure are not loaded. |
| writes | allowed, refused | The answer of `production_writes` for this tab. |

## What never happens

| Never | When |
|---|---|
| a change without a primary key | key is not complete and editing is on |
| a change in a tab that may not write | writes is refused and editing is on |
| uDB suggests unlocking when that does not help | key is not complete and note is locked |
| a table with a known key is read-only without a reason | key is not unknown and editing is off and note is none |

## Editing

Whether cells can be edited and rows can be added or deleted.

Possible results: on, off.

| Rule | When | Result | Why |
|---|---|---|---|
| Row can be found | kind is table and key is complete and writes is allowed | on | The primary key says which row to change. |
| No key | key is missing or unknown | off | Without the whole primary key a change could reach other rows. |
| Views | kind is view | off | A view has no rows of its own. |
| No writes | writes is refused | off | The server refuses changes from this tab until the user unlocks writes. |

## Note

The note below the table that says why it is read-only.

Possible results: none, view, no_primary_key, locked.

| Rule | When | Result | Why |
|---|---|---|---|
| Editable | editing is on | none | There is nothing to explain. |
| Loading | kind is table and key is unknown | none | uDB does not know the reason yet. |
| View note | kind is view | view | A view stays read-only whatever the user does. |
| Key note | kind is table and key is missing | no_primary_key | Unlocking writes would not help, so the key is the reason to show. |
| Lock note | kind is table and key is complete and writes is refused | locked | The user can change this with Unlock writes. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| a production table without a primary key | kind is table, key is missing, writes is refused | no_primary_key |
| a table that can be edited | kind is table, key is complete, writes is allowed | none |
| a table that is still loading | kind is table, key is unknown | none |
| a view | kind is view | view |
| a locked production table | kind is table, key is complete, writes is refused | locked |
