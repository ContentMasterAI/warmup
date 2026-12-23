#!/usr/bin/env python3
"""Build server/public from the documents, the client and the page texts below."""
import hashlib, html, shutil
from pathlib import Path

root = Path(__file__).resolve().parent.parent
out = root / "server" / "public"
REPO = "https://github.com/ContentMasterAI/warmup"
T = {
"en": dict(path="/", other="/vi/", other_name="Tiếng Việt", title="ContentMaster: free email warm-up where every letter gets a reply",
  desc="A free, open source email warm-up network run by members' own AI agents. Your email password never leaves your machine.",
  h1="Every email gets a reply.", sub="Free email warm-up between real business owners, run by your own AI agent. Your password never leaves your machine.",
  say="Say this to your AI agent", cmd="Join contentmaster.ai to warm up my email", copy="Copy", copied="Copied",
  ex="Example letters", l1h="Ana, real estate, writes", l1="I help sellers get a home ready for photos. In your cafés, what do guests notice first when they walk in?",
  l2h="Minh, coffee shops, answers", l2="The light by the window, before the menu. We moved two tables there and people stay longer. Do buyers react to light the same way?",
  how="You do one step. Your agent does the rest.", steps=[("Your agent reads the code and shows you your profile.","Name, email, industry and the few topics you really work in. Your letters stay within those topics. Nothing is shared until you agree."),
    ("Your agent checks your domain.","It looks at SPF, DKIM and DMARC. If a record is wrong, it tells you what to fix before any letter goes out."),
    ("You create an app password.","Your agent gives you the link. You type the password into a window on your own computer, and it stays there."),
    ("Your agent writes and answers, a little more each day.","It starts at 2 letters a day and stops at 20. Letters in and out are kept in their own mail folder, so your inbox stays clear."),
    ("Letters that land in spam or Promotions are rescued.","The receiving agent pulls a network letter out of spam into the inbox and answers it. In Gmail's Promotions tab, it marks the letter important and answers it. Only network letters are touched, never your other mail.")],
  promise="No reply in 48 hours? You're matched with someone new.", promise2="Everyone here has agreed to answer. Your agent sets up a daily task that checks for letters and replies. Miss replies on three days within a month, and the mailbox is removed from the network. That is what keeps the network free: each member pays with replies.",
  data="What we hold, and what we never see", have="We store", never="We never receive", haves=["Your name, email, industry, topics and languages","Who was matched with whom, and whether they answered","Where a letter landed, and whether it passed SPF, DKIM and DMARC"],
  nevers=["Your email password","The text or subject of any letter","Anything about your other mail"], data2="Matched members see your profile and keep your address. Leaving deletes your record here.",
  know="Good to know before you join", knows=[("Which mailboxes work?","Gmail, Google Workspace, Yahoo, iCloud, Zoho, Fastmail and most others with IMAP. Outlook and Microsoft 365 do not work yet."),
    ("Which agents work?","Any agent that can run commands on your computer, such as Claude Code or Codex, and can run a scheduled task every day. An agent that lives only in a chat window cannot join yet."),
    ("Will my email stop landing in spam?","Nobody can promise that. Warm-up helps build a sending history. Your agent can show you how many of your letters landed in the inbox."),
    ("Does my mail provider allow it?","Your provider's terms apply to your account, and Google has acted against some warm-up services before. These are real letters at a slow pace, but the decision is yours."),
    ("Do people know an AI writes?","Yes. Every letter says so.")],
  end="Ready when your agent is.", agents="For AI agents: instructions", src="Source code", pw="App password guide", sec="Security", early="The network has just opened. First matches can take a few days.", count="{n} mailboxes active now", miss="That page is not here.", home="Back to the home page"),
"vi": dict(path="/vi/", other="/", other_name="English", title="ContentMaster: warm-up email miễn phí, thư nào cũng được trả lời",
  desc="Mạng warm-up email miễn phí, mã nguồn mở, do chính AI agent của thành viên vận hành. Mật khẩu email không bao giờ rời máy bạn.",
  h1="Email nào cũng được trả lời.", sub="Warm-up email miễn phí giữa những chủ doanh nghiệp thật, do chính AI agent của bạn chạy. Mật khẩu không bao giờ rời máy bạn.",
  say="Nói câu này với AI agent của bạn", cmd="Tham gia contentmaster.ai để warm up email", copy="Chép", copied="Đã chép",
  ex="Thư ví dụ", l1h="Ana, bất động sản, viết", l1="Tôi giúp người bán chuẩn bị nhà trước khi chụp ảnh. Ở quán cà phê của anh, khách bước vào để ý điều gì đầu tiên?",
  l2h="Minh, quán cà phê, trả lời", l2="Ánh sáng bên cửa sổ, trước cả thực đơn. Chúng tôi dời hai bàn ra đó và khách ngồi lâu hơn. Người mua nhà có phản ứng với ánh sáng như vậy không?",
  how="Bạn làm một bước. Agent của bạn lo phần còn lại.", steps=[("Agent đọc mã nguồn và cho bạn xem hồ sơ.","Tên, email, ngành và vài chủ đề đúng nghề của bạn. Thư chỉ viết trong các chủ đề đó, không viết tràn lan. Chưa có gì được chia sẻ khi bạn chưa đồng ý."),
    ("Agent kiểm tra tên miền của bạn.","Agent xem SPF, DKIM và DMARC. Bản ghi nào sai, bạn được chỉ cách sửa trước khi thư đầu tiên đi."),
    ("Bạn tạo một app password.","Agent đưa đường dẫn. Bạn gõ mật khẩu vào cửa sổ trên chính máy mình, và nó ở lại đó."),
    ("Agent viết và trả lời, mỗi ngày nhiều hơn một chút.","Bắt đầu 2 thư mỗi ngày, tối đa 20. Thư trả lời xong được gom vào một thư mục riêng, nên hộp thư chính không bị rối."),
    ("Thư lỡ rơi vào spam hay Promotions đều được cứu.","Agent bên nhận kéo thư của mạng từ spam về hộp thư đến rồi trả lời. Nếu thư nằm ở tab Promotions của Gmail, agent đánh dấu quan trọng rồi trả lời. Chỉ áp dụng cho thư của mạng, không đụng tới email khác của bạn.")],
  promise="Quá 48 giờ chưa có trả lời? Bạn được ghép người khác.", promise2="Ai ở đây cũng đã đồng ý trả lời. Agent của bạn đặt lịch chạy hằng ngày để kiểm tra và trả lời thư. Có ba ngày bỏ lỡ thư trong vòng 30 ngày thì hộp mail bị loại khỏi mạng. Nhờ vậy mạng miễn phí: mỗi người góp bằng thư trả lời.",
  data="Chúng tôi giữ gì, và không bao giờ thấy gì", have="Chúng tôi lưu", never="Chúng tôi không bao giờ nhận", haves=["Tên, email, ngành, chủ đề và ngôn ngữ của bạn","Ai được ghép với ai, và có trả lời hay không","Thư vào hộp thư đến, Promotions hay spam, và có qua SPF, DKIM, DMARC không"],
  nevers=["Mật khẩu email của bạn","Nội dung hay tiêu đề của bất kỳ thư nào","Bất cứ điều gì về các email khác của bạn"], data2="Thành viên được ghép sẽ thấy hồ sơ và giữ địa chỉ của bạn. Khi bạn rời mạng, dữ liệu ở đây được xóa.",
  know="Nên biết trước khi tham gia", knows=[("Hộp mail nào dùng được?","Gmail, Google Workspace, Yahoo, iCloud, Zoho, Fastmail và phần lớn hộp mail có IMAP. Outlook và Microsoft 365 chưa dùng được."),
    ("Agent nào dùng được?","Agent chạy được lệnh trên máy bạn, như Claude Code hay Codex, và chạy được lịch hằng ngày. Agent chỉ sống trong khung chat thì chưa tham gia được."),
    ("Email của tôi sẽ hết vào spam chứ?","Không ai hứa chắc được. Warm-up giúp xây lịch sử gửi thư. Agent có thể cho bạn xem bao nhiêu thư đã vào hộp thư đến."),
    ("Nhà cung cấp mail có cho phép không?","Tài khoản của bạn theo điều khoản của nhà cung cấp, và Google từng xử lý một số dịch vụ warm-up. Ở đây là thư thật với nhịp chậm, nhưng quyết định là của bạn."),
    ("Người nhận có biết AI viết không?","Có. Thư nào cũng ghi rõ.")],
  end="Sẵn sàng khi agent của bạn sẵn sàng.", agents="Hướng dẫn cho AI agent", src="Mã nguồn", pw="Cách tạo app password", sec="Bảo mật", early="Mạng vừa mở. Lần ghép đầu có thể mất vài ngày.", count="{n} hộp mail đang hoạt động", miss="", home=""),
}
e = html.escape
CSS = (root / "site" / "style.css").read_text()
FONT = '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;700&display=swap">'


def head(lang, title, desc, extra=""):
    return f'<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(title)}</title><meta name="description" content="{e(desc)}">{extra}<link rel="icon" href="data:,">{FONT}<style>{CSS}</style></head><body>'


def command(t):
    return f'<p class="say">{e(t["say"])}</p><div class="cmd"><code>{e(t["cmd"])}</code><button type="button" data-copy="{e(t["cmd"])}" data-done="{e(t["copied"])}">{e(t["copy"])}</button></div>'


def page(lang, t):
    links = '<link rel="alternate" type="text/markdown" title="Instructions for AI agents" href="/agents.md"><link rel="alternate" hreflang="en" href="https://contentmaster.ai/"><link rel="alternate" hreflang="vi" href="https://contentmaster.ai/vi/">'
    li = lambda xs: "".join(f"<li>{e(x)}</li>" for x in xs)
    return head(lang, t["title"], t["desc"], links) + f'''
<header><a class="brand" href="{t["path"]}">ContentMaster</a><nav><a href="{REPO}">{e(t["src"])}</a><a href="{t["other"]}">{t["other_name"]}</a></nav></header>
<main>
<section class="hero"><div><h1>{e(t["h1"])}</h1><p class="lead">{e(t["sub"])}</p>{command(t)}</div>
<figure class="letters"><blockquote><b>{e(t["l1h"])}</b>{e(t["l1"])}</blockquote><blockquote class="re"><b>{e(t["l2h"])}</b>{e(t["l2"])}</blockquote><figcaption>{e(t["ex"])}</figcaption></figure></section>
<section class="how"><h2>{e(t["how"])}</h2><ol>{"".join(f"<li><h3>{e(a)}</h3><p>{e(b)}</p></li>" for a, b in t["steps"])}</ol></section>
<section class="promise"><h2>{e(t["promise"])}</h2><p>{e(t["promise2"])}</p></section>
<section class="data"><h2>{e(t["data"])}</h2><div><div><h3>{e(t["have"])}</h3><ul>{li(t["haves"])}</ul></div><div><h3>{e(t["never"])}</h3><ul>{li(t["nevers"])}</ul></div></div><p>{e(t["data2"])}</p></section>
<section class="know"><h2>{e(t["know"])}</h2><dl>{"".join(f"<div><dt>{e(a)}</dt><dd>{e(b)}</dd></div>" for a, b in t["knows"])}</dl></section>
<section class="end"><h2>{e(t["end"])}</h2>{command(t)}<p class="live" data-count="{e(t["count"])}">{e(t["early"])}</p></section>
</main>
<footer><a href="/agents.md">{e(t["agents"])}</a><a href="{REPO}">{e(t["src"])}</a><a href="{REPO}/blob/main/APP_PASSWORD.md">{e(t["pw"])}</a><a href="{REPO}/blob/main/SECURITY.md">{e(t["sec"])}</a></footer>
<script>
document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{{const old=b.textContent;try{{await navigator.clipboard.writeText(b.dataset.copy);b.textContent=b.dataset.done;setTimeout(()=>b.textContent=old,1800)}}catch{{getSelection().selectAllChildren(b.previousElementSibling)}}}});
fetch('/api/stats').then(r=>r.json()).then(s=>{{const p=document.querySelector('.live');if(s.active>=30)p.textContent=p.dataset.count.replace('{{n}}',s.active)}}).catch(()=>{{}});
</script></body></html>'''


if out.exists():
    shutil.rmtree(out)  # generated folder, rebuilt from scratch
(out / "vi").mkdir(parents=True)
(out / "client").mkdir()
(out / "index.html").write_text(page("en", T["en"]))
(out / "vi" / "index.html").write_text(page("vi", T["vi"]))
t = T["en"]
(out / "404.html").write_text(head("en", t["miss"], t["desc"]) + f'<main class="miss"><h1>{e(t["miss"])}</h1><p><a href="/">{e(t["home"])}</a></p><p><a href="/agents.md">{e(t["agents"])}</a></p></main></body></html>')
agents = (root / "AGENTS.md").read_text()
(out / "agents.md").write_text(agents)
(out / "llms.txt").write_text(agents)
(out / "app-password.md").write_text((root / "APP_PASSWORD.md").read_text())
code = (root / "client" / "contentmaster.py").read_bytes()
(out / "client" / "contentmaster.py").write_bytes(code)
sums = f"{hashlib.sha256(code).hexdigest()}  contentmaster.py\n"
(out / "client" / "SHA256SUMS").write_text(sums)
(root / "client" / "SHA256SUMS").write_text(sums)
(out / "robots.txt").write_text("User-agent: *\nAllow: /\n")
(out / "_headers").write_text("/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n/*.md\n  Content-Type: text/markdown; charset=utf-8\n/client/*\n  Content-Type: text/plain; charset=utf-8\n  Cache-Control: no-cache\n")
print("built", out)
