
const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 10000;

// PLUS TV saytının ünvanı
const PLUS_TV_ORIGIN =
  process.env.PLUS_TV_ORIGIN ||
  "https://melikzadeanar22-stack.github.io";

// Yalnız icazəli yayım mənbələri
const ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS || "")
  .split(",")
  .map(host => host.trim().toLowerCase())
  .filter(Boolean);

app.use(cors({
  origin: PLUS_TV_ORIGIN,
  methods: ["GET", "HEAD", "OPTIONS"]
}));

app.get("/", (req, res) => {
  res.json({
    service: "PLUS TV Server",
    status: "online"
  });
});

app.get("/proxy", async (req, res) => {
  try {
    const target = req.query.url;

    if (!target) {
      return res.status(400).send("URL is missing");
    }

    const url = new URL(target);

    if (url.protocol !== "https:") {
      return res.status(403).send("HTTPS required");
    }

    if (!ALLOWED_HOSTS.includes(url.hostname.toLowerCase())) {
      return res.status(403).send("Source not allowed");
    }

    const response = await fetch(url, }
      redirect: "manual"
    });

    if (response.status >= 300 && response.status < 400) {
      return res.status(502).send("Redirect not supported");
    }

    if (!response.ok) {
      return res.status(response.status).send("Source error");
    }

    const type = response.headers.get("content-type") || "";

    res.set("Cache-Control", "no-store");

    if (
      type.includes("mpegurl") ||
      url.pathname.toLowerCase().endsWith(".m3u8")
    ) {
      let playlist = await response.text();

      const proxyURL = (uri) => {
        const absolute = new URL(uri, url).toString();
        return "https://plus-tv-server.onrender.com/proxy?url=" + encodeURIComponent(absolute);
      };

      playlist = playlist
        .split("\n")
        .map(line => {
          const value = line.trim();

          if (!value) return line;

          if (value.startsWith("#")) {
            return line.replace(
              /URI="([^"]+)"/g,
              (_, uri) => `URI="${proxyURL(uri)}"`
            );
          }

          return proxyURL(value);
        })
        .join("\n");

      res.type("application/vnd.apple.mpegurl");
      return res.send(playlist);
    }

    res.set(
      "Content-Type",
      type || "application/octet-stream"
    );

    const data = Buffer.from(await response.arrayBuffer());
    return res.send(data);

  } catch (error) {
    console.error(error.message);
    return res.status(500).send("Server error");
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("PLUS TV Server started on port " + PORT);
});
