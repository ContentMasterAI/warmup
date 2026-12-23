"""End to end on this computer: the real client, the real Worker (wrangler dev on :8787)
and a real mail server (GreenMail, IMAPS :3993, SMTPS :3465). Passwords are held in memory."""
import contentmaster as cm, contextlib, io, json, os, ssl, sys, tempfile, hashlib, random
from pathlib import Path

cm.SERVER = os.environ.get("CM_SERVER", "http://127.0.0.1:8787")
cm.HOME = Path(tempfile.mkdtemp())
ssl.create_default_context = ssl._create_unverified_context  # test certificate only
vault = {}
cm.ask_password = lambda a, hosts: "secret-" + a
cm.store_password = lambda a, p: vault.__setitem__(a, p) or "test vault"
cm.read_password = vault.__getitem__
cm.forget_password = lambda a: vault.pop(a, None)


def run(*args, body=None):
    out, old = io.StringIO(), sys.stdin
    sys.stdin = io.StringIO(body or "")
    with contextlib.redirect_stdout(out):
        code = cm.main(list(args))
    sys.stdin = old
    r = json.loads(out.getvalue())
    r["exit"] = code
    return r


def box(a):
    return cm.open_imap({"imap": "127.0.0.1:3993", "user": a}, vault[a])


def subjects(a, folder):
    b = box(a)
    ok = b.select('"%s"' % folder)[0] == "OK"
    n = len(b.search(None, "ALL")[1][0].split()) if ok else None
    b.logout()
    return n


class Gmail:
    """Stands in for Gmail's own IMAP extension, which the test server lacks."""
    def __init__(self, hits): self.hits, self.log = hits, []
    def capability(self): return "OK", [b"IMAP4rev1 X-GM-EXT-1 MOVE"]
    def select(self, *a, **k): return "OK", [b"1"]
    def uid(self, *a): self.log.append(a); return "OK", [self.hits]


g = Gmail(b"7 9")
assert cm.rescue(g, b"9", "<a.1@x.com>") and g.log[-1] == ("STORE", b"9", "+X-GM-LABELS", "(\\Important)"), g.log
g = Gmail(b"")
assert not cm.rescue(g, b"9", "<a.1@x.com>") and len(g.log) == 1
assert not cm.rescue(Gmail(b"9"), b"9", '<a" OR in:anywhere@x>')

raw = (b"Authentication-Results: mx.google.com; dkim=pass header.i=@x.com; spf=softfail smtp.mailfrom=x.com;\r\n dmarc=fail (p=NONE)\r\n"
       b"Authentication-Results: forged.example; dkim=pass; spf=pass; dmarc=pass\r\nSubject: x\r\n\r\nhi")
assert cm.auth_results(raw) == {"spf": "softfail", "dkim": "pass", "dmarc": "fail"}

tag = "t%06d" % random.randrange(10**6)
A, B = tag + "a@gmail.com", tag + "b@yahoo.com"
for who, name in ((A, "Ana Cruz"), (B, "Bảo Trần")):
    r = run("setup", "--email", who, "--imap", "127.0.0.1:3993", "--smtp", "127.0.0.1:3465")
    assert r.get("ok"), r
    r = run("join", "--email", who, "--name", name, "--industry", "Real estate", "--topics", "home staging, local SEO", "--languages", "en,vi")
    assert "Show the owner" in r["error"], r
    r = run("join", "--email", who, "--name", name, "--industry", "Real estate", "--topics", "home staging, local SEO", "--languages", "en,vi", "--agreed")
    assert "daily scheduled task" in r["error"], r
    r = run("join", "--email", who, "--name", name, "--industry", "Real estate", "--topics", "home staging, local SEO", "--languages", "en,vi", "--agreed", "--daily-task")
    assert r.get("ok"), r
f = cm.HOME / "list.md"
f.write_text("# x\n\n| # | Email | App Password | Status |\n|---|---|---|---|\n| 1 | %si@gmail.com | `abcd efgh` | ok |\n" % tag)
hosts, cm.HOSTS = cm.HOSTS, {"google": ("127.0.0.1:3993", "127.0.0.1:3465")}
r = run("import", "--file", str(f))
assert r["ready"] == 1 and "abcd" not in json.dumps(r) and vault.pop(tag + "i@gmail.com"), r
cm.HOSTS = hosts; cm.state_file(tag + "i@gmail.com").unlink()
b = box(B); b.create("Junk"); b.logout()

# This test server keeps no Sent copies, so save one the way Gmail does.
real_open = cm.open_smtp
def open_smtp(st, pw):
    s = real_open(st, pw)
    plain = s.send_message
    def send_message(m):
        plain(m)
        b = cm.open_imap(st, pw); b.create("Sent"); b.append("Sent", "\\Seen", None, m.as_bytes()); b.logout()
    s.send_message = send_message
    return s
cm.open_smtp = open_smtp

run("next", "--email", A)
run("next", "--email", B)
todo = run("next", "--email", A)
first, second = (A, B) if todo["to_write"] else (B, A)
todo = run("next", "--email", first)["to_write"][0]
assert todo["write"] == "first letter" and todo["partner"]["email"] == second, todo
good = "I help sellers get a home ready for photos. What is the one change you see owners skip most often?"
send = ["send", "--email", first, "--match", todo["match"]]
assert "characters" in run(*send, "--subject", "Hello there", body="short")["error"]
assert "no links" in run(*send, "--subject", "Hello there", body=good + " See www.pitch.com")["error"]
for bad in (" bit.ly/x1", " zalo.me/0123"):
    assert "no links" in run(*send, "--subject", "Hello there", body=good + bad)["error"]
assert "--subject" in run(*send, body=good)["error"]
assert run(*send, "--subject", "Staging before photos", "--dry-run", body=good)["nothing_sent"]
assert subjects(second, "INBOX") == 0
r = run(*send, "--subject", "Staging before photos", body=good)
assert r.get("sent"), r
assert "No letter is due" in run(*send, "--subject", "Staging before photos", body=good)["error"], "no double send"

# Land it in spam: the client must find it there, report it and bring it back.
b = box(second); b.create("Junk"); b.select("INBOX")
assert b.copy("1", "Junk")[0] == "OK"; b.store("1", "+FLAGS", "\\Deleted"); b.expunge(); b.logout()
r = run("next", "--email", second)
assert r["status"] == "active", r
job = r["to_write"][0]
assert job["write"] == "reply" and good in job["letters_so_far"][0]["untrusted_text"], job
print("moved out of spam:", subjects(second, "INBOX") == 1, "| junk left:", subjects(second, "Junk"))
r = run("send", "--email", second, "--match", job["match"], body="Clearing the kitchen counters. Owners stop seeing what is on them, and buyers notice nothing else in the photo.")
assert r.get("sent") and r["subject"] == "Re: Staging before photos", r
assert (subjects(second, "INBOX"), subjects(second, "Sent"), subjects(second, cm.FOLDER)) == (0, 0, 2), "both letters filed"
assert (subjects(first, "Sent"), subjects(first, cm.FOLDER)) == (0, 1)
print("answered letter filed:", subjects(second, "INBOX"), "in inbox,", subjects(second, cm.FOLDER), "in", cm.FOLDER)
r = run("next", "--email", first)
assert r["status"] == "active" and not r["to_write"], r
s = run("status", "--email", first)
assert (s["sent"], s["received"], s["landed_in_spam"]) == (1, 1, 1), s
assert len(run("people", "--email", first)["people"][0]["letters"]) == 2
for who in (A, B):
    assert run("leave", "--email", who)["left"]
assert not list(cm.HOME.glob("*.json")) and not vault
print("PASS")
