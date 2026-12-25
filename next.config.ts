import type { NextConfig } from "next";

/**
 * ย้าย API ไป mena-backend-services: ตั้ง BACKEND_API_URL (เช่น https://seahorse-app-o3p3o.ondigitalocean.app)
 * ใน Vercel แล้ว redeploy → /api/* วิ่งไป <BACKEND_API_URL>/api/v1/intel/* · ไม่ตั้ง = ใช้ route เดิมในแอป
 * ที่ยังอยู่ที่นี่: /api/auth/* (ล็อกอิน NextAuth) · /api/gps/etl-retry (ใช้ GITHUB_ETL_TOKEN ที่มีแค่ใน Vercel)
 * · /api/v1/price-benchmark/docs + openapi.json (หน้าเอกสาร API สาธารณะ)
 * · /api/loss-truck/* (หน้ารถขาดทุน อ่าน snapshot + โน้ตใน analytics ยังไม่ได้ย้ายไป backend)
 * · /api/lkb-delivery (ผลงานจัดส่งลาดกระบัง อ่าน snapshot ใน analytics)
 * · /api/gpm/* (ภาพรวมกำไรรถโม่ อ่าน mena-bi.truckPL ตรง ๆ)
 */
const backend = process.env.BACKEND_API_URL?.trim().replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // ผลงานจัดส่งลาดกระบัง moved to /mixer-utilize (user 6/12/69); old links and bookmarks still land on it
  async redirects() {
    return [{ source: "/lkb-delivery", destination: "/mixer-utilize", permanent: true }];
  },
  async rewrites() {
    if (!backend) return [];
    return {
      beforeFiles: [
        {
          source:
            "/api/:path((?!(?:auth|gps/etl-retry|loss-truck|lkb-delivery|gpm|v1/price-benchmark/docs|v1/price-benchmark/openapi\\.json)(?:/|$)).+)",
          destination: `${backend}/api/v1/intel/:path`,
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
