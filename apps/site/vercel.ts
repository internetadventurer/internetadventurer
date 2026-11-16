/**
 * Vercel project configuration (replaces vercel.json; evaluated at build time, so headers can depend on the environment).
 *
 * The Content-Security-Policy is computed from the services this deployment has configured (server/security/csp.ts):
 * pages get the enforced policy plus a stricter report-only successor; the API gets a deny-all policy. Changing which
 * services are configured (an environment variable) takes effect on the next deploy, which Vercel needs for any
 * environment change anyway.
 */
import type { VercelConfig } from "@vercel/config/v1";
import { API_POLICY, pageHeaders } from "./server/security/csp.ts";

const SECURITY = [
  {
    "key": "X-Content-Type-Options",
    "value": "nosniff"
  },
  {
    "key": "Referrer-Policy",
    "value": "strict-origin-when-cross-origin"
  },
  {
    "key": "X-Frame-Options",
    "value": "DENY"
  },
  {
    "key": "Permissions-Policy",
    "value": "geolocation=(), camera=(), microphone=(), payment=(), usb=(), interest-cohort=(), browsing-topics=()"
  },
  {
    "key": "Cross-Origin-Opener-Policy",
    "value": "same-origin-allow-popups"
  },
  {
    "key": "Strict-Transport-Security",
    "value": "max-age=63072000; includeSubDomains; preload"
  },
  {
    "key": "X-DNS-Prefetch-Control",
    "value": "on"
  }
];

const config: VercelConfig = {
  ...{
  "framework": null,
  "regions": [
    "iad1"
  ],
  "installCommand": "npm ci && cd web && npm ci",
  "buildCommand": "npm run db:migrate && cd web && npm run build && cd .. && npx tsx scripts/snapshot.ts",
  "outputDirectory": "web/dist",
  "functions": {
    "api/index.ts": {
      "maxDuration": 60,
      "includeFiles": "{server/data/**,drizzle/**,node_modules/pdfkit/js/data/**}"
    },
    "api/v1/vercel/queue.ts": {
      "maxDuration": 300,
      "includeFiles": "{server/data/**,drizzle/**}",
      "experimentalTriggers": [
        {
          "type": "queue/v2beta",
          "topic": "sync-member",
          "retryAfterSeconds": 120
        }
      ]
    }
  },
  "crons": [
    {
      "path": "/api/v1/vercel/cron/schedule",
      "schedule": "*/30 * * * *"
    }
  ],
  "redirects": [
    {
      "source": "/.well-known/change-password",
      "destination": "/account",
      "permanent": false
    }
  ],
  "cleanUrls": true
},
  rewrites: [
  {
    "source": "/robots.txt",
    "destination": "/api/index"
  },
  {
    "source": "/tiles/(.*)",
    "destination": "/api/index"
  },
  {
    "source": "/api/((?!v1/vercel/queue$).*)",
    "destination": "/api/index"
  },
  {
    "source": "/:section(checkins|top|best|atlas|trips|lists|collections|journeys|story|community|tripplaces|tastes)/export.:fmt",
    "destination": "/api/index"
  },
  {
    "source": "/((?!assets/|tiles/|favicon|apple-touch-icon|icon-|og\\.png|topo\\.svg|manifest\\.webmanifest|sw\\.js|humans\\.txt|llms\\.txt|\\.well-known/|snapshot/|app\\.html).*)",
    "destination": "/app.html"
  }
],
  headers: [
    ...[
  {
    "source": "/assets/(.*)",
    "headers": [
      {
        "key": "Cache-Control",
        "value": "public, max-age=31536000, immutable"
      }
    ]
  },
  {
    "source": "/snapshot/(.*)",
    "headers": [
      {
        "key": "Cache-Control",
        "value": "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800"
      }
    ]
  },
  {
    "source": "/sw.js",
    "headers": [
      {
        "key": "Cache-Control",
        "value": "no-cache"
      },
      {
        "key": "Service-Worker-Allowed",
        "value": "/"
      }
    ]
  },
  {
    "source": "/manifest.webmanifest",
    "headers": [
      {
        "key": "Content-Type",
        "value": "application/manifest+json"
      },
      {
        "key": "Cache-Control",
        "value": "public, max-age=3600"
      }
    ]
  },
  {
    "source": "/.well-known/(.*)",
    "headers": [
      {
        "key": "Cache-Control",
        "value": "public, max-age=3600"
      }
    ]
  },
  {
    "source": "/.well-known/gpc.json",
    "headers": [
      {
        "key": "Content-Type",
        "value": "application/json"
      }
    ]
  },
  {
    "source": "/(humans|llms)\\.txt",
    "headers": [
      {
        "key": "Content-Type",
        "value": "text/plain; charset=utf-8"
      }
    ]
  }
],
    // every page: the shared security headers and the computed Content-Security-Policy
    { source: "/((?!api/|tiles/).*)", headers: [...SECURITY, ...pageHeaders(process.env)] },
    // the API (JSON, exports, photos, tiles) never loads anything
    { source: "/api/(.*)", headers: [...SECURITY, { key: "Content-Security-Policy", value: API_POLICY }] },
    { source: "/tiles/(.*)", headers: [...SECURITY, { key: "Content-Security-Policy", value: API_POLICY }] },
  ],
};

export default config;
