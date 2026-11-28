# Releasing a new piDMX version

Installed copies of piDMX check `https://github.com/thecapitolbrockville-droid/piDMX-releases/releases/latest/download/latest.json`. That is a public repository holding only the finished downloads. The source code stays private.

## One-time setup

1. Create the public repository **piDMX-releases** under thecapitolbrockville-droid. Leave it empty.
2. Create a fine-grained GitHub token:
   - Go to GitHub > Settings > Developer settings > Fine-grained tokens.
   - Under **Repository access**, choose only `piDMX-releases`.
   - Under **Repository permissions**, set **Contents** to **Read and write**.
3. In the private **piDMX** repo, go to Settings > Secrets and variables > Actions. Add the token as a secret named **RELEASES_TOKEN**.

## Each release

1. Put the new version number in `package.json` (`"version": "0.3.1"`). Add a `## 0.3.1` section to `CHANGELOG.md` in plain language. This text is what people see under "What's new".
2. Merge to `main`, then tag it: `git tag v0.3.1 && git push origin v0.3.1`.
3. The **Release** workflow tests and builds everything:
   - the app bundle
   - `latest.json`
   - the Windows installer
   - the Raspberry Pi image (about 40 minutes)
   - `install-pi.sh`

   It then publishes them all as a release in piDMX-releases.
4. Within 6 hours every piDMX shows **Update 0.3.1**, or straight away if someone presses **Check now** in Setup > Updates.

You can also run the workflow by hand from the Actions tab to build everything without publishing. The files then appear as downloads on the workflow run.

## What protects a running show

- piDMX only checks and downloads in the background. The DMX output keeps running.
- The download must match the SHA-256 checksum in `latest.json`, or it is thrown away.
- piDMX switches versions only when someone presses Install, or when auto-install is on and the lights have been idle for 10 minutes. Before switching, it saves the show and the current look.
- The launcher starts the new version. If the new version doesn't answer within 60 seconds, or crashes 5 times in 2 minutes, the launcher goes back to the previous version. It marks the failed version as bad so it isn't offered again.
- The previous version is always kept. **Setup > Updates > Go back** switches back by hand.
