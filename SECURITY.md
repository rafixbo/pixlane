# Security policy

## Pixlane's security model

Pixlane is designed so there is very little to attack:

- **No uploads, no accounts, no database.** Images are processed in the
  user's browser tab. The server only serves static files and has no upload
  endpoint and no stored user data.
- **No third-party requests.** The studio loads only its own files; there is
  no analytics, advertising or tracking code.
- **Zero dependencies.** The attack surface is the code in this repository
  plus the browser/Node platform itself.
- **Hardened static server.** `server.js` sends a restrictive
  Content-Security-Policy, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer` and a restrictive `Permissions-Policy`,
  and guards against path traversal outside `public/`.
- **Metadata privacy.** EXIF/GPS is parsed locally for the privacy report
  and stripped from outputs by re-encoding. Original files are never
  modified.
- **Untrusted input handling.** Image formats are sniffed from magic bytes,
  not extensions. SVG scripts are never executed by the studio or the CLI
  optimizer.

## Supported versions

| Version | Supported |
|---|---|
| 1.x | Yes |
| < 1.0 | No |

## Reporting a vulnerability

Please report security issues privately through GitHub's
[private vulnerability reporting](https://github.com/rafixbo/pixlane/security/advisories/new)
for this repository, rather than opening a public issue.

Include: what you found, how to reproduce it, and the impact you believe it
has. You should receive an acknowledgement within a few days. Please give a
reasonable window to fix before public disclosure; credit will be given in
the release notes unless you prefer otherwise.

Examples of things we especially want to hear about: any path where user
image data could leave the device, XSS via crafted filenames or SVG content,
service-worker cache poisoning, and path traversal in `server.js`.
