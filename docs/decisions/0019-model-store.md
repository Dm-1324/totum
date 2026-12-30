# 0019: Speech models are downloaded on request and checked by hash

- Date: 2026-12-30
- Status: accepted
- Milestone: 7

## Context
The speech models are hundreds of megabytes: too big for the repo or the installer. C: is nearly
full on the user's laptop.

## Decision
- Folder: `D:\Totum\models\<name>\<version>\`, or `%LOCALAPPDATA%\Totum\models` without a D: drive.
- D: usually lets every account on the PC change files, so host locks the folder before using it:
  `icacls` (arguments as an array) removes inherited rights and leaves the current user and SYSTEM
  only. The same goes for `D:\Totum` if host made it. This is redone and read back at every start.
  If it fails, `%LOCALAPPDATA%\Totum\models` is used instead and the island says so.
- Only host downloads, only after the user clicks, and only the files in
  `packages/host/src/models/catalogue.ts`: https addresses at a pinned revision, with exact size and
  SHA-256. No message can name an address or a file.
- A file is written as `.partial` and renamed once its hash is right. Anything else is deleted.
- All files are hashed again at every start, because other programs can write to that folder. The
  speech process starts only if they all match.
- Files are fetched one by one, not as an archive, so nothing has to be unpacked.

## Alternatives considered
- Bundling them in the installer: a 700 MB installer.
- `%LOCALAPPDATA%` for everyone: fills C:.
- NVIDIA's model as a .tar.bz2 (482 MB): smaller, but needs an unpacker for untrusted files.

## Consequences
The download is 716 MB. A download that breaks off starts that file again. A program running as the
user could still swap a file between the check and the load; it could equally change Totum itself.
