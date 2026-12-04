import type { GpsFreshness, MemberRole, OperatorStatus, TransportMode } from "@blt/shared";

/**
 * Thai-first copy. Every user-visible string lives here so an English dictionary with the
 * same shape can be added later without touching components.
 */
export const t = {
  appName: "BUS LIVE THAILAND",
  tagline: "ติดตามรถโดยสารสาธารณะทั่วประเทศไทย",
  skipToContent: "ข้ามไปยังเนื้อหาหลัก",
  loading: "กำลังโหลดข้อมูล",
  refreshing: "กำลังอัปเดตข้อมูล…",
  retry: "ลองใหม่อีกครั้ง",
  close: "ปิด",
  demo: "ข้อมูลสาธิต",
  demoExplain: "ข้อมูลนี้เป็นข้อมูลจำลองเพื่อทดสอบระบบ ไม่ใช่ข้อมูลการเดินรถจริง",
  nav: {
    main: "เมนูหลัก",
    routes: "ค้นหาเส้นทาง",
    signIn: "เข้าสู่ระบบ",
    account: "บัญชีของฉัน",
    operator: "ผู้ประกอบการ",
    overview: "ภาพรวม",
    backToSite: "กลับหน้าเว็บผู้โดยสาร",
    openMenu: "เปิดเมนู",
    closeMenu: "ปิดเมนู",
    signOut: "ออกจากระบบ",
  },
  footer: "ระบบอยู่ระหว่างพัฒนา แสดงเฉพาะเส้นทางที่ได้รับอนุมัติ และตำแหน่งรถจากอุปกรณ์ที่ได้รับอนุญาตเท่านั้น",
  error: {
    title: "โหลดข้อมูลไม่สำเร็จ",
    network: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่",
    server: "ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง",
    config: "ระบบยังตั้งค่าไม่ครบ (ตัวแปรสภาพแวดล้อมของเว็บ) กรุณาแจ้งผู้ดูแลระบบ",
    unauthenticated: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่",
    refreshFailed: "อัปเดตล่าสุดไม่สำเร็จ กำลังแสดงข้อมูลชุดก่อนหน้า",
  },
  home: {
    title: "ค้นหาเส้นทางเดินรถ",
    searchLabel: "ค้นหาเส้นทาง",
    searchPlaceholder: "เลขสาย ชื่อสาย ต้นทาง หรือปลายทาง",
    results: "ผลการค้นหา",
    emptyTitle: "ยังไม่มีเส้นทางที่เผยแพร่",
    emptyBody: "เส้นทางจะแสดงเมื่อผู้ประกอบการและเส้นทางได้รับการอนุมัติจากผู้ดูแลแพลตฟอร์มแล้ว",
    noMatchTitle: "ไม่พบเส้นทางที่ตรงกับคำค้น",
    noMatchBody: "ลองค้นหาด้วยเลขสายหรือชื่อสถานที่อื่น",
    more: "แสดงเพิ่มเติม",
  },
  route: {
    notFoundTitle: "ไม่พบเส้นทางนี้",
    notFoundBody: "เส้นทางอาจยังไม่เผยแพร่ หรือถูกระงับการแสดงผล",
    backToSearch: "กลับไปค้นหาเส้นทาง",
    operator: "ผู้ประกอบการ",
    directions: "ทิศทางการเดินรถ",
    stops: "จุดจอด",
    stopsEmptyTitle: "ยังไม่มีข้อมูลจุดจอด",
    stopsEmptyBody: "จุดจอดจะแสดงเมื่อมีข้อมูลที่ตรวจสอบแล้วเท่านั้น",
    directionsEmptyTitle: "ยังไม่มีข้อมูลทิศทางการเดินรถ",
    live: "รถที่กำลังให้บริการ",
    liveEmptyTitle: "ยังไม่มีรถที่แชร์ตำแหน่งในขณะนี้",
    liveEmptyBody: "ตำแหน่งรถจะแสดงเมื่อมีเที่ยววิ่งที่ผู้ประกอบการเปิดให้ติดตามเท่านั้น",
    lastGps: "GPS ล่าสุด",
    etaUnknown: "ยังประเมินเวลาถึงไม่ได้",
    vehicleFallback: "รถโดยสาร",
    checkedAt: "ตรวจสอบล่าสุด",
  },
  freshness: {
    ONLINE: "ออนไลน์",
    STALE: "สัญญาณล่าช้า",
    OFFLINE: "ออฟไลน์",
  } satisfies Record<GpsFreshness, string>,
  mode: {
    BUS: "รถโดยสาร",
    MINIBUS: "มินิบัส",
    VAN: "รถตู้",
    SONGTHAEW: "รถสองแถว",
    BOAT: "เรือโดยสาร",
    RAIL: "รถไฟ",
    OTHER: "อื่น ๆ",
  } satisfies Record<TransportMode, string>,
  operatorStatus: {
    PENDING: "รอตรวจสอบ",
    APPROVED: "อนุมัติแล้ว",
    REJECTED: "ไม่อนุมัติ",
    SUSPENDED: "ถูกระงับ",
  } satisfies Record<OperatorStatus, string>,
  role: {
    OWNER: "เจ้าของ",
    ADMIN: "ผู้ดูแล",
    DISPATCHER: "ผู้จัดรถ",
    VIEWER: "ผู้ดูข้อมูล",
  } satisfies Record<MemberRole, string>,
  auth: {
    signInTitle: "เข้าสู่ระบบ",
    signUpTitle: "สร้างบัญชี",
    intro: "สำหรับผู้ประกอบการ พนักงานขับรถ และผู้ดูแลระบบ ผู้โดยสารใช้งานได้โดยไม่ต้องมีบัญชี",
    email: "อีเมล",
    password: "รหัสผ่าน",
    passwordHint: "อย่างน้อย 10 ตัวอักษร",
    submitSignIn: "เข้าสู่ระบบ",
    submitSignUp: "สร้างบัญชี",
    submitting: "กำลังดำเนินการ…",
    toSignUp: "ยังไม่มีบัญชี? สร้างบัญชี",
    toSignIn: "มีบัญชีแล้ว? เข้าสู่ระบบ",
    invalidEmail: "กรุณากรอกอีเมลให้ถูกต้อง",
    invalidPassword: "รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร",
    failed: "เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบอีเมลและรหัสผ่าน",
    signUpFailed: "สร้างบัญชีไม่สำเร็จ กรุณาลองใหม่อีกครั้ง",
    checkEmail: "สร้างบัญชีแล้ว กรุณายืนยันอีเมลจากลิงก์ที่ส่งไป แล้วกลับมาเข้าสู่ระบบ",
    required: "กรุณาเข้าสู่ระบบเพื่อใช้งานหน้านี้",
  },
  account: {
    title: "บัญชีของฉัน",
    profile: "ข้อมูลผู้ใช้",
    noName: "ยังไม่ได้ตั้งชื่อ",
    platformAdmin: "ผู้ดูแลแพลตฟอร์ม",
    memberships: "องค์กรที่สังกัด",
  },
  operator: {
    title: "ภาพรวมผู้ประกอบการ",
    statOperators: "องค์กรที่สังกัด",
    statApproved: "อนุมัติแล้ว",
    statPending: "รอตรวจสอบ",
    tableTitle: "องค์กรของฉัน",
    filterLabel: "ค้นหาองค์กร",
    filterPlaceholder: "ชื่อองค์กร",
    colName: "ชื่อองค์กร",
    colRole: "บทบาท",
    colStatus: "สถานะการอนุมัติ",
    emptyTitle: "คุณยังไม่ได้สังกัดผู้ประกอบการใด",
    emptyBody: "การลงทะเบียนผู้ประกอบการจะเปิดใช้งานในระยะถัดไปของโครงการ",
    noMatch: "ไม่พบองค์กรที่ตรงกับคำค้น",
  },
} as const;

export function describeError(error: unknown): string {
  const kind = (error as { kind?: string } | null)?.kind;
  if (kind === "network") return t.error.network;
  if (kind === "config") return t.error.config;
  if (kind === "unauthenticated") return t.error.unauthenticated;
  return t.error.server;
}

const timeFormat = new Intl.DateTimeFormat("th-TH", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export const formatTime = (value: string | Date): string => {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? "–" : timeFormat.format(date);
};
