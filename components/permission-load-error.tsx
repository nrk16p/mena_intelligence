import { RefreshCw, ServerCrash } from "lucide-react"

/** Shown when the permission lookup failed (Mongo down / timeout), instead of sending the user to "no access". */
export function PermissionLoadError({ path }: { path: string }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <ServerCrash size={44} className="text-amber-500 dark:text-amber-400 mb-4" aria-hidden="true" />
      <h1 className="text-xl font-semibold text-gray-800 dark:text-white mb-2">โหลดสิทธิ์ไม่สำเร็จ</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-5 max-w-sm">
        ระบบเช็กสิทธิ์ไม่ทัน สิทธิ์ของคุณยังอยู่ครบ ลองรีเฟรชอีกครั้ง ถ้ายังไม่ได้ให้แจ้งทีม IT
      </p>
      {/* plain <a> = full reload, so the server checks permissions again */}
      <a
        href={path}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800"
      >
        <RefreshCw size={15} aria-hidden="true" />
        ลองอีกครั้ง
      </a>
    </div>
  )
}
