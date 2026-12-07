export const LANES_GLM_2 = ["Làn Vào", "Làn Ra"];
export const LANES_OUT_2 = ["Làn 3 (Ra)", "Làn 4 (Ra)"];
export const SINGLE_UNIT = ["Chung"];

export const VALID_CYCLES = ["month", "quarter", "other"];
export const VALID_GROUPS = ["Giá long môn", "Đảo thu phí", "Cabin thu phí", "Nhà điều hành", "Cáp & Chống sét", "Dự phòng (II)"];

export const DEFAULT_ITEMS = [
  // I.1 Giá long môn
  { id: "I.1.1", group: "Giá long môn", name: "Hệ thống thiết bị đọc thẻ RFID + giá treo", units: LANES_GLM_2, cycle: "quarter" },
  { id: "I.1.2", group: "Giá long môn", name: "Thiết bị chuyển mạch cho đầu đọc dự phòng", units: LANES_GLM_2, cycle: "quarter" },
  { id: "I.1.3", group: "Giá long môn", name: "Cảm biến laser phát hiện xe và giá treo", units: LANES_GLM_2, cycle: "quarter" },
  { id: "I.1.4", group: "Giá long môn", name: "Camera quan sát toàn cảnh (thẻ nhớ 128GB)", units: LANES_GLM_2, cycle: "month" },
  { id: "I.1.5", group: "Giá long môn", name: "Camera quan sát biển số xe", units: LANES_GLM_2, cycle: "month" },
  { id: "I.1.6", group: "Giá long môn", name: "Camera quan sát làn xe (thẻ nhớ 128GB)", units: LANES_GLM_2, cycle: "month" },
  { id: "I.1.7", group: "Giá long môn", name: "Đèn báo tình trạng làn", units: LANES_GLM_2, cycle: "quarter" },
  { id: "I.1.8", freqLabel: "2 tháng/lần", group: "Giá long môn", name: "Tủ điều khiển ETC", units: LANES_GLM_2, cycle: "other" },
  { id: "I.1.9", group: "Giá long môn", name: "Thiết bị chuyển mạch, hộp phối quang, định tuyến mạng", units: LANES_GLM_2, cycle: "quarter" },
  { id: "I.1.10", group: "Giá long môn", name: "Mô-đun SFP quang Single mode Gbps", units: LANES_GLM_2, cycle: "quarter" },
  { id: "I.1.11", group: "Giá long môn", name: "Thiết bị chuyển đổi tín hiệu I/O sang Ethernet", units: LANES_GLM_2, cycle: "quarter" },
  { id: "I.1.12", freqLabel: "Kiểm tra kèm đợt", group: "Giá long môn", name: "Giá treo ăng ten RFID", units: LANES_GLM_2, cycle: "other" },
  { id: "I.1.13", freqLabel: "6 tháng/lần", group: "Giá long môn", name: "Tủ chứa thiết bị đọc RFID", units: LANES_GLM_2, cycle: "other" },
  { id: "I.1.14", freqLabel: "Kiểm tra kèm đợt", group: "Giá long môn", name: "Giá treo cảm biến laser", units: LANES_GLM_2, cycle: "other" },

  // I.2 Đảo thu phí
  { id: "I.2.1", freqLabel: "2 tháng/lần", group: "Đảo thu phí", name: "Barrier tự động", units: LANES_OUT_2, cycle: "other" },
  { id: "I.2.2", freqLabel: "Kiểm tra kèm đợt", group: "Đảo thu phí", name: "Vòng từ", units: LANES_OUT_2, cycle: "other" },
  { id: "I.2.3", group: "Đảo thu phí", name: "Đèn tín hiệu giao thông", units: LANES_OUT_2, cycle: "quarter" },
  { id: "I.2.4", group: "Đảo thu phí", name: "Bảng báo điện tử", units: LANES_OUT_2, cycle: "quarter" },
  { id: "I.2.5", group: "Đảo thu phí", name: "Trụ gắn bảng báo điện tử và camera", units: LANES_OUT_2, cycle: "quarter" },
  { id: "I.2.6", group: "Đảo thu phí", name: "Còi đèn cảnh báo", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.2.7", freqLabel: "6 tháng/lần", group: "Đảo thu phí", name: "Cabin thu phí", units: LANES_OUT_2, cycle: "other" },
  { id: "I.2.8", group: "Đảo thu phí", name: "Khung chống va cabin và chống va đầu đảo", units: SINGLE_UNIT, cycle: "quarter" },

  // I.3 Cabin thu phí
  { id: "I.3.1", group: "Cabin thu phí", name: "Máy tính thu phí", units: SINGLE_UNIT, cycle: "month" },
  { id: "I.3.2", group: "Cabin thu phí", name: "Màn hình máy tính thu phí", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.3.3", group: "Cabin thu phí", name: "Bàn điều khiển thủ công", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.3.4", group: "Cabin thu phí", name: "Tủ điều khiển làn", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.3.5", group: "Cabin thu phí", name: "Chuyển mạch Ethernet công nghiệp 8 cổng Gbps", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.3.6", group: "Cabin thu phí", name: "Bộ lưu điện (UPS) tại cabin", units: SINGLE_UNIT, cycle: "quarter" },

  // I.4 Nhà điều hành
  { id: "I.4.1", group: "Nhà điều hành", name: "Máy chủ dữ liệu thu phí", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.4.2", group: "Nhà điều hành", name: "Màn hình máy chủ", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.4.3", group: "Nhà điều hành", name: "Bộ chuyển đổi màn hình - bàn phím - chuột (KVM Switch)", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.4.4", group: "Nhà điều hành", name: "Firewall", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.4.5", group: "Nhà điều hành", name: "Camera quan sát phòng máy chủ", units: SINGLE_UNIT, cycle: "quarter" },

  // I.5 & I.6 Cáp & Chống sét
  { id: "I.5.1", group: "Cáp & Chống sét", name: "Hệ thống cáp tín hiệu, điều khiển, cáp điện, cáp quang, tiếp đất", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.5.2", group: "Cáp & Chống sét", name: "Hộp phối quang (ODF) 8 cổng", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.5.3", group: "Cáp & Chống sét", name: "Hộp phối quang (ODF) 32 cổng dạng rack", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.6.1", group: "Cáp & Chống sét", name: "Thiết bị cắt lọc sét 1 pha 20A, 63A", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "I.6.2", group: "Cáp & Chống sét", name: "Hệ thống chống sét trực tiếp (hệ tiếp địa < 4 Ohm)", units: SINGLE_UNIT, cycle: "quarter" },

  // II Dự phòng thực hiện
  { id: "II.1", freqLabel: "1 năm/lần", group: "Dự phòng (II)", name: "Bảo trì, bảo dưỡng Giá Long Môn", units: SINGLE_UNIT, cycle: "other" },
  { id: "II.2", freqLabel: "6 tháng/lần", group: "Dự phòng (II)", name: "Bảo dưỡng hố ga kỹ thuật", units: SINGLE_UNIT, cycle: "other" },
  { id: "II.3", group: "Dự phòng (II)", name: "Thiết bị nguồn 24VDC (Giá long môn)", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "II.4", group: "Dự phòng (II)", name: "Bộ PoE cho camera toàn cảnh, biển số và làn xe (GLM)", units: LANES_GLM_2, cycle: "quarter" },
  { id: "II.5", group: "Dự phòng (II)", name: "Tủ điện cho giá long môn", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "II.6", group: "Dự phòng (II)", name: "Các tủ điện Cabin và trên đảo thu phí", units: LANES_OUT_2, cycle: "quarter" },
  { id: "II.7", group: "Dự phòng (II)", name: "Thiết bị chuyển mạch Ethernet 24 cổng (Nhà điều hành)", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "II.8", group: "Dự phòng (II)", name: "Thiết bị chuyển mạch (Nhà điều hành)", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "II.9", group: "Dự phòng (II)", name: "Tủ Rack U42 (Nhà điều hành)", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "II.10", group: "Dự phòng (II)", name: "Bộ lưu điện (UPS) (Nhà điều hành)", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "II.11", group: "Dự phòng (II)", name: "Bộ nguồn PoE (midspan) (Nhà điều hành)", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "II.12", group: "Dự phòng (II)", name: "Điều hòa nhiệt độ tại phòng máy chủ", units: SINGLE_UNIT, cycle: "quarter" },
  { id: "II.13", freqLabel: "1 năm/lần", group: "Dự phòng (II)", name: "Máy biến áp", units: SINGLE_UNIT, cycle: "other" },
  { id: "II.14", freqLabel: "6 tháng/lần", group: "Dự phòng (II)", name: "Máy phát điện", units: SINGLE_UNIT, cycle: "other" },
  { id: "II.15", freqLabel: "1 năm/lần", group: "Dự phòng (II)", name: "Tủ ATS", units: SINGLE_UNIT, cycle: "other" }
];

export const STAGES = [
  { label: "1. Trước làm", tag: "TRƯỚC KHI LÀM", slug: "Truoc_khi_lam", color: "#facc15", border: "#eab308" },
  { label: "2. Trong làm", tag: "TRONG KHI LÀM", slug: "Trong_khi_lam", color: "#38bdf8", border: "#0ea5e9" },
  { label: "3. Sau làm", tag: "SAU KHI LÀM", slug: "Sau_khi_lam", color: "#4ade80", border: "#22c55e" }
];

export const GROUPS = ["Tất cả", "Giá long môn", "Đảo thu phí", "Cabin thu phí", "Nhà điều hành", "Cáp & Chống sét", "Dự phòng (II)"];

export const DEFAULT_STATION_PINS = {
  "Trạm Tiến Châu - Văn Hóa": "1101",
  "Trạm QL12A": "1212",
  "Trạm Cự Nẫm": "1303",
  "Trạm Việt Trung": "1404",
  "Trạm Nhật Lệ 2": "1505",
  "Trạm QL9B": "1606"
};

export const EMBEDDED_FIREBASE_CONFIG = {
  apiKey: "AIzaSyDhJ0EUp8VtYk-9b05k-RD984wCINI-RIU",
  authDomain: "etc-baoduong.firebaseapp.com",
  databaseURL: "https://etc-baoduong-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "etc-baoduong",
  storageBucket: "etc-baoduong.firebasestorage.app",
  messagingSenderId: "513612266123",
  appId: "1:513612266123:web:52f193539de778598d328e"
};

export const GOOGLE_DRIVE_SYNC_URL = "https://script.google.com/macros/s/AKfycbwNqFsk8gqDpCrDFMDnGA-h0Mvskm_JlijXRqbTJxzVDx5DwflHjgg4WJQ0qdxPw6HgCA/exec";
