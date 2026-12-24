# 0013: Reading documents and the user's folders

- Date: 2026-12-24
- Status: accepted
- Milestone: 5

## Context
Totum reads files the user downloads, so the parser meets broken and hostile input inside host,
the one process with OS access. A hang or crash there stops every capability (2026-12-20).

## Decision
PDF text comes from `unpdf` 3.1.0 (MIT; bundles pdf.js, Apache-2.0); .docx is unzipped with
`node:zlib` and needs no library. Both run in a worker thread with a heap limit, a 15 s kill,
and caps on file size, pages and text. Files are named `Downloads\a.pdf`, inside Documents,
Downloads and Desktop only, and links are read before anything follows them.

## Alternatives considered
- `pdfjs-dist`: 37.6 MB and an optional native canvas; unpdf is 2.5 MB with no dependencies.
- `mammoth` for .docx: eight dependencies for formatting we don't need.
- Parsing in host's main thread with a promise timeout: a synchronous loop can't be interrupted.

## Consequences
A native crash inside a worker would still take host down (supervised: it restarts). The memory
limit is a watchdog on the whole process, checked every 50 ms, not an OS limit: a very fast
allocation can still get past it. A separate parser process is on the milestone 9 list. No OCR, so
scanned PDFs have no text. ripgrep and Windows Search are not used yet: search walks names only.
