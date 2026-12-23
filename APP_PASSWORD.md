# Creating an app password

An app password is a separate password for one program. The owner creates it, types it into the ContentMaster window, and can cancel it at any time without changing the normal password.

It opens the whole mailbox. Treat it like the normal password: not in a chat, not in a note, not in an email.

## Gmail and Google Workspace

1. Turn on 2-Step Verification: https://myaccount.google.com/signinoptions/two-step-verification
2. Open https://myaccount.google.com/apppasswords
3. Type a name such as `ContentMaster` and choose **Create**.
4. Copy the 16 letters into the ContentMaster window. Spaces do not matter.

If the page says the setting is not available, 2-Step Verification is off, the account uses only security keys, Advanced Protection is on, or a Workspace administrator has blocked app passwords.

**Cancel it:** same page, the bin icon beside the name.

## Yahoo

Account Security (https://login.yahoo.com/account/security), then **App password**. Cancel it in the same place.

## iCloud Mail

https://account.apple.com, **Sign-In and Security**, then **App-Specific Passwords**. Two-factor authentication must be on. Cancel it in the same list.

## Zoho

https://accounts.zoho.com, **Security**, then **App Passwords**. IMAP access must be on in Zoho Mail settings. Accounts outside the US data centre use other server names, for example `--imap imap.zoho.eu --smtp smtp.zoho.eu`.

## Fastmail

**Settings**, **Privacy & Security**, then **App passwords**. Choose access to Mail (IMAP and SMTP).

## Other providers

Look for "app password" in the provider's help, and its IMAP and SMTP server names, then:

```bash
python3 contentmaster.py setup --email you@example.com --imap imap.example.com --smtp smtp.example.com
```

## Outlook and Microsoft 365

Not supported in this version. These mailboxes need a Microsoft sign-in instead of an app password.
