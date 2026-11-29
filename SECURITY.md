# Security Policy

## Reporting a vulnerability

**Do not open a public GitHub issue for a security vulnerability.** Public issues would put every self-hosted infyOutreach instance at risk before a fix exists.

Instead, report privately using GitHub's **Private vulnerability reporting** ("Report a vulnerability" under the repository's Security tab). If that is unavailable, contact the maintainers through the private channel listed on the repository profile.

Please include:

- A description of the vulnerability and its impact.
- Steps to reproduce, or a proof of concept.
- The version / commit you tested.
- Any suggested fix, if you have one.

## What to expect

- Acknowledgement within 3 business days.
- An initial assessment within 7 business days.
- Coordinated disclosure: we agree a disclosure date with you, ship a fix first, and credit you in the release notes unless you prefer to stay anonymous.

## Scope notes

- infyOutreach stores provider credentials encrypted at rest (AES-GCM, key held only as a Worker secret). Reports about credential handling, OAuth flows, webhook signature verification, session handling and the REST API are especially welcome.
- Vulnerabilities in a third-party email provider's own service belong to that provider — but tell us if infyOutreach's integration makes one worse.
- Running an outdated, self-modified fork is your responsibility; security fixes are published against the latest release.

## Supported versions

Only the latest release receives security fixes. Upgrade guidance is in `docs/upgrade.md`.
