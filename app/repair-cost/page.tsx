import { FileUploadForm } from "@/components/file-upload-form"

export default function RepairCostPage() {
  return (
    <div>
      <div className="mb-6">
        {/* Same name as the sidebar item (lib/nav.ts) */}
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
          ปันส่วนค่าซ่อมตามฟลีท
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          อัปโหลดไฟล์ LDT, GPM และค่าซ่อม แล้วได้ไฟล์ Excel ที่แบ่งค่าซ่อมให้แต่ละฟลีท
        </p>
      </div>

      <FileUploadForm />
    </div>
  )
}