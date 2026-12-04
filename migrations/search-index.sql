-- Apply ONLY to a separate SEARCH_INDEX D1 database.
CREATE VIRTUAL TABLE IF NOT EXISTS search_documents USING fts5(url UNINDEXED, title, description, published_at UNINDEXED, tokenize='unicode61');
