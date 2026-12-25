"use client"

import Link from "next/link"
import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { useSession } from "next-auth/react"
import { ShieldX } from "lucide-react"
import { AccessRequestBox } from "./access-request-box"

// ?from=/cost (ถ้า layout ส่งมา) ใส่ชื่อหน้าลงข้อความขอสิทธิ์ให้แอดมินรู้ว่าขอหน้าไหน
function fromPath(raw: string | null): string | null {
  if (!raw) return null
  const path = raw.split(/[?#]/)[0].slice(0, 80)
  // รับเฉพาะรูปแบบ path ของเว็บ กันคนแต่งข้อความแปลก ๆ ใส่ลิงก์มา
  return /^\/[A-Za-z0-9/_-]*$/.test(path) && !path.startsWith("//") ? path : null
}

function UnauthorizedView({ from }: { from: string | null }) {
  const { data: session, status } = useSession()
  const email = session?.user?.email ?? null
  const message = email
    ? `ขอสิทธิ์เข้า Mena Intel${from ? ` หน้า ${from}` : ""} · บัญชี ${email}`
    : null

  if (status === "unauthenticated") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
        <ShieldX size={44} className="text-gray-400 dark:text-gray-500 mb-4" aria-hidden="true" />
        <h1 className="text-xl font-semibold text-gray-800 dark:text-white mb-2">ยังไม่ได้เข้าสู่ระบบ</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-5 max-w-sm">
          เข้าสู่ระบบด้วยอีเมลบริษัทก่อน แล้วค่อยเปิดหน้านี้อีกครั้ง
        </p>
        <Link
          href="/login"
          className="inline-flex min-h-[40px] items-center rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800"
        >
          เข้าสู่ระบบ
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <ShieldX size={44} className="text-gray-400 dark:text-gray-500 mb-4" aria-hidden="true" />
      <h1 className="text-xl font-semibold text-gray-800 dark:text-white mb-2">คุณยังไม่มีสิทธิ์เปิดหน้านี้</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-5 max-w-sm">
        คัดลอกข้อความด้านล่างส่งให้ผู้ดูแลระบบ แอดมินจะเพิ่มสิทธิ์ให้ตามแผนกของคุณ
      </p>
      <AccessRequestBox message={message}>
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-white/15 dark:text-gray-200 dark:hover:bg-white/5"
        >
          กลับหน้าแรก
        </Link>
      </AccessRequestBox>
    </div>
  )
}

function UnauthorizedWithParams() {
  const from = fromPath(useSearchParams().get("from"))
  return <UnauthorizedView from={from} />
}

// fallback แสดงหน้าเดียวกัน (ยังไม่มีชื่อหน้า) แทนหน้าว่างตอนโหลดครั้งแรก
export default function UnauthorizedPage() {
  return (
    <Suspense fallback={<UnauthorizedView from={null} />}>
      <UnauthorizedWithParams />
    </Suspense>
  )
}
