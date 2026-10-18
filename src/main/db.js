import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'

const db = new Database(join(app.getPath('userData'), 'library.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS books (
                                     id INTEGER PRIMARY KEY,
                                     title TEXT NOT NULL,
                                     format TEXT NOT NULL,
                                     path TEXT NOT NULL UNIQUE,
                                     page_count INTEGER,
                                     cover_path TEXT,
                                     date_added TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS progress (
                                        book_id INTEGER PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
    current_page INTEGER DEFAULT 0,
    last_read TEXT
    );
  CREATE TABLE IF NOT EXISTS collections (
                                           id INTEGER PRIMARY KEY,
                                           name TEXT NOT NULL UNIQUE COLLATE NOCASE,
                                           created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS collection_books (
                                                collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY (collection_id, book_id)
    );
`)

// migrations: columns added after the first version of the database
const have = new Set(db.prepare('PRAGMA table_info(books)').all().map((c) => c.name))
if (!have.has('rating')) db.exec('ALTER TABLE books ADD COLUMN rating INTEGER NOT NULL DEFAULT 0')
if (!have.has('rtl')) db.exec('ALTER TABLE books ADD COLUMN rtl INTEGER NOT NULL DEFAULT 0')

export default db
