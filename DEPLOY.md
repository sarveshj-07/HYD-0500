# Deploy HYD-0500 with Vercel and Cloudflare R2

GitHub holds the private source repository. Vercel builds and serves the app, search data, routing graph and other supporting files. Cloudflare R2 serves **one public PMTiles file** with the six city layers and the buildings. The app downloads small byte ranges as you move around the map.

Allow time for the first Git push and the R2 upload. The current archive is about 153 MB. A private repository keeps the source private. Visitors can still download the public map data. Keep the attribution and license information in the app.

## 1. Build the project and the upload file

Install [Node.js 24 LTS](https://nodejs.org/) and [Git](https://git-scm.com/downloads). Use Terminal on macOS or Linux, or Git Bash on Windows. Open a terminal in the `hyd-0500` folder that contains `package.json` and `vercel.json`.

```sh
node --version
git --version
npm install && npm run build
npm run data
```

The build runs the tests and checks the local snapshot. The last command combines and verifies the two snapshot archives. It prints **Upload to R2** followed by a path like `work/r2/hyd-ca7cdb1e6e9e4429.pmtiles`. The letters and digits come from the file contents. **Use your printed filename** throughout this guide. You can also rename the file to `hyd-v1.pmtiles`, the example used below.

The file in `work/r2/` is the only upload to R2. The individual files in `dist/data/` each cover only part of the map. Leave `work/`, `dist/` and `.env.local` out of Git. The project's `.gitignore` already covers them.

## 2. Push to a private GitHub repository

1. Sign in to [GitHub](https://github.com/) and click **+** in the upper right → **New repository**.
2. Choose your personal account under **Owner**, enter `hyd-0500` under **Repository name**, and select **Private**.
3. Leave **Add README**, **Add .gitignore** and **Add license** off. Click **Create repository**.
4. Under **Quick setup**, select **HTTPS** and copy the repository URL.
5. Run the following in the project folder to check its existing Git settings.

```sh
git status
git remote -v
```

If Git reports “not a git repository”, first confirm you are in the folder containing `package.json`. For a copy downloaded without Git history, initialize it once.

```sh
git init -b main
git add .
git status
git commit -m "Import HYD-0500"
```

If Git asks for your identity before the first commit, run `git config user.name "Your Name"` and `git config user.email "you@example.com"` with your name and GitHub email, then repeat the commit.

For the supplied Git project the code is already committed on `main`. If `git remote -v` printed nothing, replace `YOUR-USERNAME` with your username or paste your copied HTTPS URL and run both lines. If `origin` already points at the new private repo, run only the push.

```sh
git remote add origin https://github.com/YOUR-USERNAME/hyd-0500.git
git push -u origin main
```

If `origin` points to a different project, preserve it and use a different remote name for this push.

```sh
git remote add hyd-private https://github.com/YOUR-USERNAME/hyd-0500.git
git push -u hyd-private main
```

Complete the GitHub sign-in prompt in your browser. Refresh the GitHub page. Check the **Private** badge and confirm that `vercel.json`, `package.json` and `data/snapshot/` are present. Keep the snapshot parts in Git so fresh Vercel builds can run the tests and build the routing graph.

## 3. Create an R2 bucket and publish the file

1. Go to [Cloudflare](https://dash.cloudflare.com/sign-up), create an account, verify your email and select the account in the dashboard.
2. Open **Storage & databases → R2 object storage → Overview** ([direct link](https://dash.cloudflare.com/?to=/:account/r2/overview)). If prompted to activate R2, review the plan and billing details before continuing.
3. Click **Create bucket**. Use a dedicated name such as `hyd-0500-public`, leave location on **Automatic** and storage class on **Standard**, then click **Create bucket**.
4. Open the bucket → **Objects → Upload → Select from computer**. Choose the single file from step 1. Upload it at the top level of the bucket and wait for confirmation. Compare the object size to the printed size.
5. Choose one public access option below. **Anyone with the URL can read objects in this bucket.** Keep account keys, raw private files and credentials elsewhere.

| Use | Click path under the bucket's **Settings** |
| --- | --- |
| First test | **Public Development URL → Enable**. Type `allow` and click **Allow**. Copy the displayed `https://pub-….r2.dev` URL. This endpoint is rate-limited. |
| Production | Add your domain to the same Cloudflare account first. Choose **Custom Domains → Add**, enter a dedicated hostname such as `tiles.example.com`, then **Continue → Connect Domain**. Wait for **Active**. You can disable the development URL once the custom domain works. |

Append a slash and your filename to the public base URL. Save the resulting address as your **PMTiles URL**, for example `https://tiles.example.com/hyd-v1.pmtiles`. Use the direct HTTPS object URL with no query, fragment, signed token or credentials. The dashboard and S3 API addresses are for account operations.

Keep the uploaded bytes unchanged. Use `application/vnd.pmtiles` or `application/octet-stream` if choosing a content type. Leave HTTP **Content-Encoding** unset. The archive already compresses its tiles. For versioned files you can set `Cache-Control: public, max-age=31536000, immutable, no-transform` in object metadata.

## 4. Test byte ranges before deploying

Replace `<PMTILES_URL>` with the full address from step 3, removing both angle brackets. In Git Bash or Terminal run the header check.

```sh
curl -I -H "Range: bytes=0-1023" <PMTILES_URL>
```

Look for **HTTP 206 Partial Content** and **Content-Range**. For the supplied snapshot the relevant lines should look like this, with the total changing for a new build.

```http
HTTP/2 206
content-range: bytes 0-1023/152761252
content-length: 1024
```

`curl -I` sends a HEAD request. Some hosts ignore Range on HEAD and respond with 200. **Confirm with the same GET request the map uses**, even when HEAD succeeds. This command discards the body and prints the headers.

```sh
curl -sS -D - -o /dev/null -H "Range: bytes=0-1023" "https://tiles.example.com/hyd-v1.pmtiles"
```

A **200 on the ranged GET** means the endpoint is sending the whole file. The map will fail to load correctly. Check the public object URL, bypass redirects and disable any compression, proxy or custom caching rule that changes or strips byte ranges. Repeat the GET until you see 206 and the correct byte positions. A 403 usually means public access is off. For a 404, check the case and path of the object name.

## 5. Import the GitHub project in Vercel

1. Go to [Vercel](https://vercel.com/signup) → **Continue with GitHub** and authorize your account. In the dashboard select your team or personal workspace → **Add New… → Project**.
2. Under **Import Git Repository** select GitHub. If the private repo is missing, choose **Adjust GitHub App Permissions** or **Install**, select your GitHub account → **Only select repositories → hyd-0500 → Install** or **Save**. Return to Vercel and click **Import** beside `hyd-0500`.
3. Set the **Project Name** and keep **Root Directory** at `./` if `vercel.json` is at the top of your repository. For a nested project choose **Edit** and select the folder containing that file. The repository sets the following build options.

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node.js | 24.x recommended. If needed change it in **Project → Settings → Build and Deployment → Node.js Version**. |

4. Expand **Environment Variables** on the import screen. For the key enter `VITE_PMTILES_URL`. For the value paste the exact public URL from step 3, with no quotes. Choose **Add**. Include **Production** and **Preview** wherever the environment selector is shown.
5. Click **Deploy**. Wait for **Ready**. Open **Go to Dashboard → Settings → Environment Variables** and verify that `VITE_PMTILES_URL` is saved for both **Production** and **Preview**. If missing, choose **Add New**, select **Config** if prompted, fill in the key, value and environments, then **Save**. For an existing value open **… → Edit**. [Redeploy after any change](#8-redeploy-after-changing-an-environment-variable).
6. Find the production address under **Project → Settings → Domains**. Copy the exact origin, for example `https://hyd-0500.vercel.app`. Your actual name may have a suffix. A successful build can show a map error until step 6 allows this origin.

`VITE_` values are visible to every visitor. Never paste an R2 access key or a Cloudflare API token into this setting. Builds on Vercel require the URL. When configured, `dist/` contains no PMTiles files. The regular build needs neither a connection to R2 nor GIS tools.

## 6. Allow your app to read R2 with CORS

The browser requires the R2 server to allow requests from the address of the app. This rule is called **Cross-Origin Resource Sharing** or CORS.

1. Open **Cloudflare → R2 object storage → Overview → your bucket → Settings → CORS Policy → Add CORS policy**. For an existing policy choose **Edit** and retain any other rules you need.
2. Paste the JSON below. Replace the first origin with the exact Vercel production origin you copied. An origin includes the scheme, hostname and any port. Omit paths and trailing slashes.
3. Click **Save**, allow about 30 seconds for the rule to propagate, then reload the Vercel app.

```json
[
  {
    "AllowedOrigins": [
      "https://hyd-0500.vercel.app",
      "http://localhost:5173",
      "http://localhost:4173",
      "http://127.0.0.1:5173",
      "http://127.0.0.1:4173"
    ],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range"],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges", "Content-Encoding"],
    "MaxAgeSeconds": 3600
  }
]
```

**Pull request previews** have different origins. In Vercel open **Project → Deployments → the preview → Visit**. Add its exact origin to `AllowedOrigins`. A stable branch alias can be reused across pushes to that branch. Avoid allowing every project on `vercel.app`. Add any extra local port printed by Vite if needed. An origin change takes only an R2 policy update when the PMTiles URL stays the same.

For a cached custom domain that still returns old CORS headers, open the domain in Cloudflare → **Caching → Configuration → Purge Cache → Custom Purge** and purge only the affected object URL.

## 7. Verify the deployed map

Use your own three values in the following command, in order. They are the public object URL, the path of the file you uploaded, and the Vercel app origin.

```sh
npm run data:check-host -- https://tiles.example.com/hyd-v1.pmtiles work/r2/hyd-v1.pmtiles https://hyd-0500.vercel.app
```

This tests the start and middle of the archive against the local bytes. It also checks for 206, the total size, the allowed origin and exposed headers. If you kept the generated filename, use it in both the URL and the local path.

1. Open the Vercel site in Chrome. Open **⋮ → More tools → Developer tools → Network**. Leave **Disable cache** unchecked, filter for `pmtiles` and reload. Pan, zoom into HITEC City and enable buildings.
2. Confirm requests go to **your R2 filename**. Click one → **Headers**. Check **Status Code 206**, `Content-Range` and `Access-Control-Allow-Origin` matching your app on a network response. Test selecting a building and a street.
3. Reload after the first visit. In **Application → Cache storage** expand the `hyd-ranges:` entry. After panning, entries should include the full versioned filename plus `?range=…`. The service worker caches visited ranges only. New areas still need connectivity.
4. In **Network**, clear the filter. Check the document and `sw.js` for `Cache-Control: no-cache` and a hashed file under `/assets/` for `max-age=31536000, immutable`. Responses should include `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.

To try R2 from your own computer, create `.env.local` next to `package.json`. Put your URL on one line as shown in `.env.example`, then restart `npm run dev`. For the service worker use `npm run build` followed by `npm run preview`. Removing that setting locally restores the bundled snapshot after the next build.

## 8. Redeploy after changing an environment variable

**Vite embeds the URL in the JavaScript and service worker at build time.** Saving a variable leaves existing deployments unchanged.

1. In Vercel open **Project → Settings → Environment Variables**. Edit `VITE_PMTILES_URL`, select the intended environments and click **Save**.
2. Open **Project → Deployments**. Find the correct production or preview commit, click **… → Redeploy** and confirm the target environment. You may leave **Use existing Build Cache** unchecked for a clean rebuild. Click **Redeploy**.
3. Wait for **Ready**. Close old map tabs, reopen the production or preview URL and repeat the network check. Redeploy each existing preview that needs the new value.

Vercel's GitHub integration builds on pushes. By default `main` updates production. Other branches and pull requests get preview deployments. Future pushes use the saved values for their environment.

## 9. Add a custom domain for the app

Use a hostname such as `map.example.com` for the app. Reserve `tiles.example.com` for the data.

1. Open **Vercel → Project → Settings → Domains → Add Existing**. Enter the app domain, choose **Production** and click **Add**.
2. Copy the DNS record details Vercel displays. Open the company managing your domain's DNS → **DNS → Records → Add record**. On Cloudflare the path is **Websites → your domain → DNS → Records → Add record**.
3. Copy the **Type**, **Name** and **Value** exactly from Vercel. A subdomain usually gets a `CNAME` with name `map`. A root domain usually gets an `A` record with name `@`. Add the verification `TXT` record if Vercel requests one. Preserve unrelated mail and website records. Click **Save**.
4. Return to **Vercel → Project → Settings → Domains**, refresh and wait for **Valid Configuration** and HTTPS.
5. Add the new app origin, for example `https://map.example.com`, to the R2 CORS policy in step 6. Keep the Vercel origin if you still use it. Repeat the check in step 7 with the new app origin.

## 10. How to update map data

1. Start with the updated source snapshot. `npm run data` rebuilds the upload from the checked-in data. For newer upstream data, first follow [Rebuild from source data](README.md#rebuild-from-source-data) to update the pinned sources and run `npm run data:refresh` with the required GIS tools. Keep the generated graph, search, simulation and mesh files from that same release.
2. Run `npm run data`. Changed bytes produce a different filename. Upload the new file to the same R2 bucket using its generated name or a fresh version such as `hyd-v2.pmtiles`. **Never overwrite a published filename.** Keep the previous object for existing tabs and rollback.
3. Run the range checks from step 4 and `npm run data:check-host` from step 7 with the new filename. The old CORS policy still applies to new objects in the same bucket.
4. Update `VITE_PMTILES_URL` for Preview and Production. When the source data changed, commit and push the matching `data/` and configuration changes and deploy that commit. If only the URL changed, redeploy the current commit as in step 8.
5. Verify the new filename in **Network**. Each range cache key includes the full URL and byte offsets. Changing the filename selects a fresh cache on activation and prevents old bytes from mixing with the new archive. For rollback, restore the previous URL and deploy the matching Git revision.

### Provider references

[GitHub repository setup](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository) · [R2 uploads](https://developers.cloudflare.com/r2/objects/upload-objects/) · [R2 public access](https://developers.cloudflare.com/r2/buckets/public-buckets/) · [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/) · [Vercel variables](https://vercel.com/docs/environment-variables/managing-environment-variables) · [Redeployment](https://vercel.com/docs/deployments/managing-deployments#redeploy-a-project) · [Vercel domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain)
