# Your laptop from zero

A new Mac or Ubuntu laptop, locked down and ready to build, in an hour.

This guide starts with a laptop fresh out of the box and ends with it locked down, holding your keys safely, and running
this repository's checks green. It covers **macOS** (27 Golden Gate, Apple silicon) and **Ubuntu** (26.04 LTS) side by
side; where the steps differ, both are shown. Then [From zero to production](deploy-from-zero.md) takes it from there.

Like moving into a new house: change the locks first (the OS), put every key on one ring (Bitwarden), then bring in the
furniture (the tools).

**Time:** about an hour, most of it downloads.

## 1. First boot: lock the machine

| | macOS | Ubuntu |
|---|---|---|
| Updates | System Settings › General › Software Update: install everything, and turn on automatic updates, security responses included | `sudo apt update && sudo apt full-upgrade`; security updates install on their own (`unattended-upgrades` is on by default) |
| Disk encryption | System Settings › Privacy & Security › **FileVault**: on. Keep the recovery key in Bitwarden (step 2), not in iCloud, if the laptop is for work | choose **encryption in the installer** (TPM-backed, or a passphrase). It can't be added later without reinstalling |
| Firewall | System Settings › Network › Firewall: on | `sudo ufw enable` |
| Lock | lock on sleep and screen saver, at most 5 minutes; Touch ID for unlock | Settings › Privacy › Screen Lock: on, at most 5 minutes |
| Lost or stolen | Find My Mac on (it can erase the laptop) | keep the encryption passphrase in Bitwarden; a lost Ubuntu laptop is safe while it's encrypted and locked |

Use a normal (non-administrator) account day to day if you can; enter the admin password only when a step needs it.

## 2. Bitwarden: one ring for every key

Every password, passkey, one-time code seed, recovery code and SSH key lives in Bitwarden. It's open source, works the
same on macOS, Ubuntu and phones, and its shared collections are how the team holds the platform accounts
([accounts and shared credentials](deploy-from-zero.md#2-accounts-and-shared-credentials)).

### Choose the plan

| Who | Plan | Why |
|---|---|---|
| You, personally | **Premium** (about $1.65 a month, billed yearly) | the built-in **authenticator** (one-time codes) is a Premium feature; Free stores the seed but won't show codes |
| You and one other admin | a **Free organization**, plus Premium for each of you | Free organizations share up to two collections between two people; each person needs Premium to see shared one-time codes |
| Three admins or more | **Teams** (about $4 per person a month) | paid organizations include Premium features for every member |

### Create the account

1. Sign up at [vault.bitwarden.com](https://vault.bitwarden.com) with your own email (personal, not the role mailbox).
2. **Master password:** use the passphrase generator (5 words or more), and learn it. It's the one secret Bitwarden can't
   reset.
3. **Two-step login for Bitwarden itself** (Settings › Security › Two-step login): add a **hardware security key**
   (FIDO2, such as a YubiKey), then a second one as a backup, and download the **recovery code**. You can also add
   **log in with passkey** (up to five) for quick sign-in on your own devices.
4. Write the master password and the recovery code on paper and keep it somewhere safe at home. Never keep Bitwarden's
   own second factor *inside* Bitwarden: if the vault is locked, you'd be locked out of the key that opens it.

### Install it

| | macOS | Ubuntu |
|---|---|---|
| Desktop app | download the **.dmg** from [bitwarden.com/download](https://bitwarden.com/download/) (the Mac App Store build can't be the SSH agent in step 3) | `sudo snap install bitwarden` (the Snap build supports the SSH agent; the Flatpak build doesn't) |
| Browser extension | Bitwarden for your browser, signed in | the same |
| Command line (`bw`) | `brew install bitwarden-cli` (after step 4 installs Homebrew) | `sudo snap install bw` |
| Phone | Bitwarden from the App Store or Google Play | the same |

Turn on **unlock with biometrics** (Touch ID) in the desktop app and extension, and set the vault to lock after 15
minutes idle and on sleep.

### Passkeys and one-time codes

Prefer, in this order: **passkey**, then **hardware key**, then **one-time code**. Never use SMS when anything else is
offered.

- **Passkeys:** in the browser extension, keep "Ask to save and use passkeys" on, and turn off the browser's own password
  manager so passkeys don't end up split between two places. Bitwarden saves and fills passkeys through its browser
  extension and phone apps; on a Mac, pick Bitwarden when the browser asks where to save one.
- **One-time codes (TOTP):** when a site shows a QR code for an authenticator app, open its login item in Bitwarden and
  scan it (or paste the setup key) into **Authenticator key**. The code then fills itself after the password. This is how
  shared role accounts work: everyone with the collection can sign in, and nobody forwards codes.
- **Your own crown jewels**, meaning your email, your Apple Account or Google account, your personal GitHub account and
  Bitwarden itself, get passkeys or hardware keys, not codes in the same vault as their passwords. One lost vault should
  never open everything.
- **Recovery codes:** every site that offers them; save them as a note in the login item.

## 3. Your SSH key and signed commits, held by Bitwarden

Bitwarden's desktop app can be your SSH agent, so the private key never sits on disk, and each use can ask for approval.
You need Git 2.34 or later and OpenSSH 8.8 or later (both OSes ship newer).

1. Desktop app › Settings: **Enable SSH agent**, and choose **Ask for authorization when using SSH agent**.
2. New item › **SSH key**: generate one (Ed25519), named after this laptop.
3. Point SSH at Bitwarden's agent, in your shell's start-up file:

   | | macOS (zsh) | Ubuntu (bash) |
   |---|---|---|
   | File | `~/.zshrc` | `~/.bashrc` |
   | Line | `export SSH_AUTH_SOCK="$HOME/.bitwarden-ssh-agent.sock"` | `export SSH_AUTH_SOCK="$HOME/snap/bitwarden/current/.bitwarden-ssh-agent.sock"` |

   Open a new terminal; `ssh-add -L` should list the key.
4. In GitHub › Settings › SSH and GPG keys, add the **public** key twice: once as an **Authentication key** and once as a
   **Signing key**.
5. Sign every commit with it:

   ```sh
   git config --global user.name "Your Name"
   git config --global user.email "you@example.com"          # an address verified on your GitHub account
   git config --global gpg.format ssh
   git config --global user.signingkey "$(ssh-add -L | head -1)"
   git config --global commit.gpgsign true
   git config --global tag.gpgsign true
   ```

6. Check it: `ssh -T git@github.com` greets you by name, and the next commit shows **Verified** on GitHub.

## 4. The developer tools

| | macOS | Ubuntu |
|---|---|---|
| Build tools | `xcode-select --install` | `sudo apt install -y git curl build-essential` |
| Package manager | [Homebrew](https://brew.sh): `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"` | apt (built in) |
| GitHub CLI | `brew install gh` | `sudo apt install -y gh` |
| mise (tool versions) | `brew install mise` | `curl -fsSL https://mise.run \| sh` |
| Turn mise on | `echo 'eval "$(mise activate zsh)"' >> ~/.zshrc` | `echo 'eval "$(mise activate bash)"' >> ~/.bashrc` |

Open a new terminal, then:

```sh
gh auth login --web --git-protocol ssh    # your own GitHub account; the token goes in the OS keychain
mise use -g node@lts                       # Node by default: the latest LTS (26 today)
```

**Node: the latest LTS, matched to Vercel.** Outside a project, `node@lts` always gives you the newest long-term-support
release. Inside this repository, `mise.toml` pins the same major version that `.node-version`, `package.json`'s `engines`,
the container image and CI use, and that Vercel runs: **26**. When Node 27 becomes LTS (October 2027) and Vercel offers it,
change all five together in one commit.

## 5. Clone and set up the repository

```sh
gh repo clone internetadventurer/internetadventurer && cd internetadventurer
mise run setup
```

`setup.sh` is safe to run again and skips whatever is done already. `mise run setup` skips its system step, so install a
container runtime first (OrbStack on macOS: `brew install --cask orbstack`; Docker Engine on Ubuntu:
`sudo apt install -y docker.io docker-compose-v2`), or run `apps/site/scripts/setup.sh` directly, which does it for you.
It installs the toolchain from `mise.toml` (Node 26, pnpm, Python, uv, the Vercel and GitHub CLIs), every package in the
pnpm workspace and Playwright's browser. It starts Postgres and an S3 store in containers, writes `.env` with fresh local secrets,
and runs the migrations. On Ubuntu it may add you to the `docker` group; log out and back in, then run it again.

Then sign in to Vercel as **yourself** (a team member, not the role account): `vercel login`.

## 6. Prove it works

```sh
mise run check    # types, unused code, the build, docs, unit and browser tests, the ops checks
mise run dev      # http://localhost:8000
```

Add your Foursquare app's id and secret to `.env` to sign in locally ([Development](../../docs/development.md) has the rest).

## 7. Keep it that way

- **Weekly:** `brew upgrade` or `sudo apt update && sudo apt upgrade`, then `mise upgrade`.
- **Lost or stolen laptop:** erase it (Find My, or rely on the encryption), then in Bitwarden › Settings › Security,
  **deauthorize sessions**. Remove this laptop's SSH key from GitHub and from Bitwarden, and sign out its sessions in
  GitHub, Vercel and Cloudflare.
- **New laptop:** repeat this page; your keys come with Bitwarden. Make a new SSH key per laptop rather than copying one,
  so each can be revoked alone.
