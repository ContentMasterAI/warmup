# Security

## What the client does

- Connects to the owner's IMAP and SMTP servers over verified TLS, and to `https://contentmaster.ai/api`. Nothing else.
- Searches mail by the address of a matched partner, and the Sent folder for its own network letters. It opens a letter only when its Message-ID matches the hash that partner reported.
- Sends only to the partner fixed by the match. No command accepts a free recipient address.
- Changes in the mailbox: brings network letters back from spam or the archive, marks those in Gmail's Promotions tab important, marks answered ones read, files them and the sent copies in a ContentMaster folder. It deletes no mail.
- Gives the agent plain text only. HTML, attachments, links and quoted history are removed.
- Does not update itself, start itself, or install anything.

## Reading the code

`client/contentmaster.py` is one file. Useful places to look:

| Question | Look at |
|---|---|
| Where does it connect? | `api`, `open_imap`, `open_smtp` |
| What leaves for contentmaster.ai? | calls to `api(` and entries added to `st["unreported"]` |
| Where does the password go? | `ask_password`, `store_password`, `read_password` |
| What is run on the computer? | calls to `subprocess.run` (password window and key store only) |

Each release has a SHA-256 in `client/SHA256SUMS`. A new version is a new file to read and choose.

## Remaining risks

- **An app password opens the whole mailbox.** The narrow use is a property of this code, not of the password.
- **Other programs of the same user.** On macOS the Keychain item can be read by programs running as the owner through the `security` tool. That includes the AI agent itself. On Linux without a keyring the password is in a file only that user can read.
- **Letters from strangers reach an AI agent.** The client strips and labels them, but an agent with wide permissions should still treat them as untrusted.
- **Matched members learn the address** and keep it after either side leaves.
- **The server is trusted to match fairly.** It can see who was matched with whom, and it can choose partners. It cannot read or send mail.
- **Password windows on Windows and key storage on Linux** have not been tested as widely as macOS.

## Reporting a problem

Please use GitHub's private vulnerability reporting on this repository: **Security**, then **Report a vulnerability**.
