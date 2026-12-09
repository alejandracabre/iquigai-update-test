# Get new versions

New versions are published at https://github.com/alejandracabre/iquigai. Your deploy is your own copy of that repo on GitHub. Vercel rebuilds your app whenever your copy changes, so updating means copying the new version into your repo.

Your data, your password, and your Vercel environment variables are not part of the code. Updating does not touch them.

## Before you update

1. Read what changed on the releases page: https://github.com/alejandracabre/iquigai/releases
2. Optional but safe: in the Neon console, create a branch of your database as a backup. If something goes wrong, you can restore from it.

## If your repo is a fork

You have a fork if your repo page on GitHub says "forked from alejandracabre/iquigai" under its name.

1. Open your repo on GitHub.
2. Click **Sync fork**, then **Update branch**.
3. Vercel starts a new production deploy. Database migrations run during that build.

## If you used the Deploy button

The Deploy button makes a new repo that is not linked to iquigai, so GitHub has no Sync button. Do this once from a terminal on your computer. You need git installed.

```bash
git clone https://github.com/YOUR-NAME/YOUR-REPO.git
cd YOUR-REPO
git remote add upstream https://github.com/alejandracabre/iquigai.git
git fetch upstream
git merge upstream/main --allow-unrelated-histories -X theirs -m "Update from iquigai"
git push
```

Replace `YOUR-NAME/YOUR-REPO` with your repo. The first merge needs `--allow-unrelated-histories` because the two repos started apart. `-X theirs` keeps the new version where both changed the same line.

For later updates, in the same folder:

```bash
git pull
git fetch upstream
git merge upstream/main -m "Update from iquigai"
git push
```

If you changed the code yourself, git may stop and list conflicts. Open each file it names, keep the lines you want, then run `git add .`, `git commit`, and `git push`.

## After the update

1. In Vercel, open **Deployments** and wait for the new production deploy to say Ready.
2. The build log shows the migrations that ran, or "No pending migrations to apply."
3. Open your CRM and log in. Check Settings > AI connections. If the tool list changed, the release notes say so: disconnect the connector in your chat app and connect it again.

If the build fails, open the build log in Vercel. Your previous deploy keeps running until a new one succeeds, so nothing is lost. You can also choose **Promote** on the previous deploy to roll back. Promote rolls back the code, not the database. Use the Neon backup branch for the data.
