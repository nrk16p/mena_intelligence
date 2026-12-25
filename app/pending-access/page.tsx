"use client"

import Link from "next/link"
import { useSession, signOut } from "next-auth/react"
import { Clock, Mail } from "lucide-react"
import { AccessRequestBox } from "../unauthorized/access-request-box"

const ADMIN_EMAIL = "narongkorn.a@menatransport.co.th"

export default function PendingAccessPage() {
  const { data: session, status } = useSession()
  const email = session?.user?.email ?? null
  const message = email ? `ขอสิทธิ์เข้า Mena Intel · บัญชี ${email}` : null
  const mailto = `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent("ขอสิทธิ์เข้าใช้งาน Mena Intelligence")}${
    message ? `&body=${encodeURIComponent(message)}` : ""
  }`

  if (status === "unauthenticated") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4">
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">ยังไม่ได้เข้าสู่ระบบ</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 max-w-sm leading-relaxed mb-5">
          เข้าสู่ระบบด้วยอีเมลบริษัทก่อน แล้วค่อยขอสิทธิ์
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
    <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 dark:bg-amber-950/30 mb-5">
        <Clock size={32} className="text-amber-500" aria-hidden="true" />
      </div>

      <h1 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
        รอการอนุมัติสิทธิ์
      </h1>

      <p className="text-sm text-gray-600 dark:text-gray-400 max-w-sm leading-relaxed mb-1">
        บัญชี{" "}
        {email ? (
          <span className="font-medium text-gray-800 dark:text-gray-200 break-all">{email}</span>
        ) : (
          <>
            <span className="inline-block h-4 w-40 align-middle animate-pulse rounded bg-gray-200 dark:bg-white/10" aria-hidden="true" />
            <span className="sr-only">กำลังโหลดบัญชี</span>
          </>
        )}{" "}
        ยังไม่ได้รับสิทธิ์เข้าใช้งาน
      </p>
      <p className="text-sm text-gray-600 dark:text-gray-400 max-w-sm leading-relaxed mb-5">
        คัดลอกข้อความส่งแอดมินทางไลน์ หรือส่งอีเมลก็ได้ พอแอดมินเพิ่มสิทธิ์แล้ว กดปุ่มเข้าใช้งานด้านล่าง
      </p>

      <AccessRequestBox message={message}>
        <a
          href={mailto}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-white/15 dark:text-gray-200 dark:hover:bg-white/5"
        >
          <Mail size={15} aria-hidden="true" />
          ส่งอีเมลขอสิทธิ์
        </a>
      </AccessRequestBox>

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {/* โหลดหน้าแรกใหม่ทั้งหน้า สิทธิ์อ่านจากฐานข้อมูลทุกครั้ง ถ้ายังไม่ได้สิทธิ์จะกลับมาหน้านี้เอง */}
        <button
          type="button"
          onClick={() => window.location.assign("/")}
          className="inline-flex min-h-[40px] items-center rounded-lg bg-gray-900 px-4 text-sm font-medium text-white hover:opacity-90 transition-opacity dark:bg-white dark:text-gray-900"
        >
          ได้สิทธิ์แล้ว เข้าใช้งาน
        </button>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-300 px-4 text-sm text-gray-600 hover:bg-gray-50 dark:border-white/15 dark:text-gray-300 dark:hover:bg-white/5 transition-colors"
        >
          ออกจากระบบ / เปลี่ยนบัญชี
        </button>
      </div>
    </div>
  )
}
