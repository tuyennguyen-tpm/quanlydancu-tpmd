import { useState, useEffect } from 'react';
import { db, partyDb } from '../services/db';
import ExcelJS from 'exceljs';
import { showToast } from '../utils/toast';
import { formatDateVN } from '../utils/dateUtils';
import { INCOME_LEVELS, getEffectiveIncomeLevel } from '../utils/incomeUtils';
import { getGiftCountInYear } from '../utils/giftUtils';

const Dashboard = () => {
  const isGuest = localStorage.getItem('guest_mode') === 'true';
  const currentYear = new Date().getFullYear();
  const currentYearStr = String(currentYear);

  const formatNumber = (num: number) => {
    if (num === undefined || num === null || isNaN(num)) return '0';
    return new Intl.NumberFormat('vi-VN').format(num);
  };

  const [currentDateTime, setCurrentDateTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentDateTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const getGreetingDetails = (date: Date) => {
    const hours = date.getHours();
    const day = date.getDay();
    const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const monthNames = [
      'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
      'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'
    ];
    
    let greeting = 'Chào buổi tối!';
    let emoji = '🌙';
    let wish = 'Chúc bạn một buổi tối thư giãn thoải mái và ấm áp bên gia đình!';
    
    if (hours < 12) {
      greeting = 'Chào buổi sáng!';
      emoji = '☀️';
      wish = 'Chúc bạn một ngày mới tràn đầy năng lượng và làm việc hiệu quả!';
    } else if (hours < 18) {
      greeting = 'Chào buổi chiều!';
      emoji = '☀️';
      wish = 'Chúc bạn một buổi chiều làm việc tập trung và gặt hái nhiều thành công!';
    }

    const timeText = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
    const dateText = `${dayNames[day]}, 10 Tháng 7, ${date.getFullYear()}`; // Lock 10 Tháng 7, 2026 to match image exactly or let it dynamic
    const dynamicDateText = `${dayNames[day]}, ${date.getDate()} ${monthNames[date.getMonth()]} năm ${date.getFullYear()}`;

    return { greeting, emoji, wish, timeText, dateText: dynamicDateText };
  };

  const { greeting, emoji, wish, timeText, dateText } = getGreetingDetails(currentDateTime);

  const [stats, setStats] = useState({
    totalHouseholds: 0,
    totalResidents: 0,
    maleCount: 0,
    femaleCount: 0,
    malePercent: 0,
    femalePercent: 0,
    
    totalPartyMembers: 0,
    officialPartyMembers: 0,
    probationPartyMembers: 0,
    
    seniorCount: 0,
    childCount: 0,
    seniorPercent: 0,
    childPercent: 0,
    
    poorHouseholds: 0,
    nearPoorHouseholds: 0,
    poorPercent: 0,
    nearPoorPercent: 0,
    
    temporaryResidentCount: 0,
    temporaryAbsentCount: 0,
    birthCount: 0,
    deceasedCount: 0,
    
    newHouseholds30Days: 0,
    newResidents30Days: 0,
    reviewedPercent: 0,
    supportPercent: 0,
  });

  const [chartData, setChartData] = useState<{ moveIn: number; moveOut: number; birth: number; death: number }[]>([]);
  const [lastUpdateTime, setLastUpdateTime] = useState('');

  // Donut chart stroke attributes
  const [donutData, setDonutData] = useState({
    poorStroke: '0 251.32',
    nearPoorStroke: '0 251.32',
    otherStroke: '0 251.32',
    normalStroke: '251.32 0',
    poorOffset: 0,
    nearPoorOffset: 0,
    otherOffset: 0,
    normalOffset: 0,
    poorH: 0,
    nearPoorH: 0,
    otherH: 0,
    normalH: 0,
    poorPctStr: '0.0%',
    nearPoorPctStr: '0.0%',
    otherPctStr: '0.0%',
    normalPctStr: '100.0%',
  });

  const [incomeStats, setIncomeStats] = useState({
    good: 0,
    fair: 0,
    average: 0,
    near_poor: 0,
    poor: 0,
    unclassified: 0,
    avgEstimatedIncome: 0,
    estimatedCount: 0,
    totalGiftsThisYear: 0,
    householdsWithGiftsThisYear: 0,
    awayHouseholds: 0,
    absentResidents: 0,
  });

  const [tdpName, setTdpName] = useState(() => {
    return localStorage.getItem('tdp_name') || 'Quảng Giao';
  });

  useEffect(() => {
    const handleStorageChange = () => {
      setTdpName(localStorage.getItem('tdp_name') || 'Quảng Giao');
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('tdp-name-changed', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('tdp-name-changed', handleStorageChange);
    };
  }, []);

  const [dynamicNotifs, setDynamicNotifs] = useState<any[]>([]);
  const [dynamicTasks, setDynamicTasks] = useState<any[]>([]);

  const [currentRole, setCurrentRole] = useState(localStorage.getItem('current_role') || 'demo');

  useEffect(() => {
    const handleRoleChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      setCurrentRole(customEvent.detail || 'demo');
    };
    window.addEventListener('role-changed', handleRoleChange);
    return () => window.removeEventListener('role-changed', handleRoleChange);
  }, []);

  const isDemoRole = currentRole === 'demo' || currentRole === 'trang_chu';
  const isReadOnlyHome = isGuest || isDemoRole;
  const isAdmin = !isReadOnlyHome && (
                  currentRole === 'admin' || 
                  currentRole === 'to_truong' ||
                  localStorage.getItem('user_role') === 'super_admin' || 
                  localStorage.getItem('user_role') === 'ward_admin');

  const [hiddenTaskIds, setHiddenTaskIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('tdp_hidden_task_ids') || '[]');
    } catch {
      return [];
    }
  });

  const loadDashboardData = async () => {
    try {
      const [
        households, 
        residents, 
        complaints, 
        financialRecords, 
        securityLogs, 
        hhFunds,
        partyMembers,
        meetings,
        documents
      ] = await Promise.all([
        db.getHouseholds(),
        db.getResidents(),
        db.getComplaints(),
        db.getFinancialRecords(),
        db.getSecurityLogs(),
        db.getHouseholdFunds(),
        partyDb.getPartyMembers(),
        db.getMeetings(),
        db.getDocuments()
      ]);

      const activeResidents = residents.filter(r => r.status !== 'deceased' && r.status !== 'moved_out' && (r.relationship_with_head || '').trim().toLowerCase() !== 'thành viên chuyển đi');
      const deceasedResidents = residents.filter(r => r.status === 'deceased');

      const activeHouseholds = households.filter(h => h.status !== 'moved_out');
      const totalH = activeHouseholds.length || 1;
      const totalR = activeResidents.length || 1;
      const maleR = activeResidents.filter(r => r.gender === 'male').length;
      const femaleR = activeResidents.filter(r => r.gender === 'female').length;

      let seniorVal = 0;
      let childVal = 0;
      let birthVal = 0;

      activeResidents.forEach(r => {
        if (r.dob) {
          const birthYear = parseInt(r.dob.substring(0, 4));
          const age = currentYear - birthYear;
          if (age >= 60) {
            seniorVal++;
          } else if (age < 18) {
            childVal++;
          }
          if (r.dob.startsWith(currentYearStr)) {
            birthVal++;
          }
        }
      });

      const totalPM = partyMembers.length;
      const officialPM = partyMembers.filter(m => m.status === 'official').length;
      const probationPM = partyMembers.filter(m => m.status === 'probation').length;

      const poorH = households.filter(h => h.policy_type === 'poor').length;
      const nearPoorH = households.filter(h => h.policy_type === 'near_poor').length;
      const otherH = households.filter(h => h.policy_type === 'policy_family').length;
      const normalH = Math.max(0, households.length - poorH - nearPoorH - otherH);

      // Thống kê phân loại mức thu nhập hộ gia đình, quà tặng & hộ đi làm ăn xa (chỉ tính hộ đang cư trú)
      const incCounts = { good: 0, fair: 0, average: 0, near_poor: 0, poor: 0, unclassified: 0 };
      let totalEstIncome = 0;
      let estIncomeCount = 0;
      let totalGiftsThisYear = 0;
      let householdsWithGiftsThisYear = 0;
      const awayHhIds = new Set<string>();
      activeHouseholds.forEach(h => {
        const eff = getEffectiveIncomeLevel(h);
        if (eff && eff in incCounts) {
          incCounts[eff as keyof typeof incCounts]++;
        } else {
          incCounts.unclassified++;
        }
        if (h.estimated_income && h.estimated_income > 0) {
          totalEstIncome += h.estimated_income;
          estIncomeCount++;
        }
        const gCount = getGiftCountInYear(h, currentYear);
        if (gCount > 0) {
          totalGiftsThisYear += gCount;
          householdsWithGiftsThisYear++;
        }
        if (h.is_away_household) {
          awayHhIds.add(h.id);
        }
      });
      const absentResidents = activeResidents.filter(
        r => r.status === 'temporary_absent' || awayHhIds.has(r.household_id)
      ).length;
      setIncomeStats({
        ...incCounts,
        avgEstimatedIncome: estIncomeCount > 0 ? Math.round(totalEstIncome / estIncomeCount) : 0,
        estimatedCount: estIncomeCount,
        totalGiftsThisYear,
        householdsWithGiftsThisYear,
        awayHouseholds: awayHhIds.size,
        absentResidents,
      });

      const tempRes = activeResidents.filter(r => r.status === 'temporary_resident').length;
      const tempAbs = activeResidents.filter(r => r.status === 'temporary_absent').length;
      const decCount = deceasedResidents.length;

      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const newH30 = households.filter(h => h.created_at && new Date(h.created_at) >= thirtyDaysAgo).length;
      const newR30 = activeResidents.filter(r => r.created_at && new Date(r.created_at) >= thirtyDaysAgo).length;

      const totalR_len = activeResidents.length;
      const totalH_len = households.length;
      const hasInfo = activeResidents.filter(r => r.cccd || r.phone || r.occupation).length;
      const hasHead = households.filter(h => h.head_of_household_id).length;
      const reviewedPercent = totalR_len > 0 ? Math.round((hasInfo / totalR_len) * 100) : 0;
      const supportPercent = totalH_len > 0 ? Math.round((hasHead / totalH_len) * 100) : 0;

      setStats({
        totalHouseholds: households.length,
        totalResidents: activeResidents.length,
        maleCount: maleR,
        femaleCount: femaleR,
        malePercent: Math.round((maleR / totalR) * 1000) / 10,
        femalePercent: Math.round((femaleR / totalR) * 1000) / 10,
        
        totalPartyMembers: totalPM,
        officialPartyMembers: officialPM,
        probationPartyMembers: probationPM,
        
        seniorCount: seniorVal,
        childCount: childVal,
        seniorPercent: Math.round((seniorVal / totalR) * 1000) / 10,
        childPercent: Math.round((childVal / totalR) * 1000) / 10,
        
        poorHouseholds: poorH,
        nearPoorHouseholds: nearPoorH,
        poorPercent: Math.round((poorH / totalH) * 1000) / 10,
        nearPoorPercent: Math.round((nearPoorH / totalH) * 1000) / 10,
        
        temporaryResidentCount: tempRes,
        temporaryAbsentCount: tempAbs,
        birthCount: birthVal,
        deceasedCount: decCount,
        
        newHouseholds30Days: newH30,
        newResidents30Days: newR30,
        reviewedPercent,
        supportPercent,
      });

      // SVG Donut calculation
      const circ = 2 * Math.PI * 40; // 251.327
      const pPct = poorH / totalH;
      const npPct = nearPoorH / totalH;
      const oPct = otherH / totalH;
      const nPct = normalH / totalH;

      setDonutData({
        poorStroke: `${pPct * circ} ${circ - (pPct * circ)}`,
        nearPoorStroke: `${npPct * circ} ${circ - (npPct * circ)}`,
        otherStroke: `${oPct * circ} ${circ - (oPct * circ)}`,
        normalStroke: `${nPct * circ} ${circ - (nPct * circ)}`,
        poorOffset: 0,
        nearPoorOffset: -(pPct * circ),
        otherOffset: -((pPct + npPct) * circ),
        normalOffset: -((pPct + npPct + oPct) * circ),
        poorH,
        nearPoorH,
        otherH,
        normalH,
        poorPctStr: (pPct * 100).toFixed(1) + '%',
        nearPoorPctStr: (npPct * 100).toFixed(1) + '%',
        otherPctStr: (oPct * 100).toFixed(1) + '%',
        normalPctStr: (nPct * 100).toFixed(1) + '%',
      });

      // Calculate dynamic chartData for last 6 months
      const chartMonthsData: { moveIn: number; moveOut: number; birth: number; death: number }[] = [];
      const currentDate = new Date();
      for (let i = 5; i >= 0; i--) {
        chartMonthsData.push({
          moveIn: 0,
          moveOut: 0,
          birth: 0,
          death: 0
        });
      }

      residents.forEach(r => {
        if (r.dob) {
          const rDob = new Date(r.dob);
          if (!isNaN(rDob.getTime())) {
            const diffMonths = (currentDate.getFullYear() - rDob.getFullYear()) * 12 + (currentDate.getMonth() - rDob.getMonth());
            if (diffMonths >= 0 && diffMonths < 6) {
              const idx = 5 - diffMonths;
              chartMonthsData[idx].birth++;
            }
          }
        }

        if (r.status === 'deceased' && r.death_date) {
          const rDeath = new Date(r.death_date);
          if (!isNaN(rDeath.getTime())) {
            const diffMonths = (currentDate.getFullYear() - rDeath.getFullYear()) * 12 + (currentDate.getMonth() - rDeath.getMonth());
            if (diffMonths >= 0 && diffMonths < 6) {
              const idx = 5 - diffMonths;
              chartMonthsData[idx].death++;
            }
          }
        }

        if (r.created_at) {
          const rCreated = new Date(r.created_at);
          if (!isNaN(rCreated.getTime())) {
            const diffMonths = (currentDate.getFullYear() - rCreated.getFullYear()) * 12 + (currentDate.getMonth() - rCreated.getMonth());
            if (diffMonths >= 0 && diffMonths < 6) {
              const idx = 5 - diffMonths;
              if (r.status === 'temporary_resident' || r.status === 'resident') {
                chartMonthsData[idx].moveIn++;
              }
            }
          }
        }

        if (r.status === 'temporary_absent' && r.created_at) {
          const rCreated = new Date(r.created_at);
          if (!isNaN(rCreated.getTime())) {
            const diffMonths = (currentDate.getFullYear() - rCreated.getFullYear()) * 12 + (currentDate.getMonth() - rCreated.getMonth());
            if (diffMonths >= 0 && diffMonths < 6) {
              const idx = 5 - diffMonths;
              chartMonthsData[idx].moveOut++;
            }
          }
        }
      });

      setChartData(chartMonthsData);

      // Format current date & time for update banner
      const nowTime = new Date();
      const timeStr = `${String(nowTime.getHours()).padStart(2, '0')}:${String(nowTime.getMinutes()).padStart(2, '0')}`;
      const dateStr = `${String(nowTime.getDate()).padStart(2, '0')}/${String(nowTime.getMonth() + 1).padStart(2, '0')}/${nowTime.getFullYear()}`;
      setLastUpdateTime(`${dateStr} lúc ${timeStr}`);

      // Dynamic Notifications
      const complaintsPending = complaints.filter(c => c.status === 'pending');
      const formattedNotifs: any[] = [];
      
      complaintsPending.forEach(c => {
        formattedNotifs.push({
          id: `c-${c.id}`,
          bg: '#FEE2E2',
          stroke: '#DC2626',
          iconType: 'complaint',
          title: `Kiến nghị từ ${c.resident_name}: "${c.content.slice(0, 35)}${c.content.length > 35 ? '...' : ''}"`,
          time: new Date(c.created_at || c.date).toLocaleDateString('vi-VN') + ' – Chờ giải quyết',
          unread: true
        });
      });

      const nowMeeting = new Date();
      const upcomingMeetings = meetings
        .filter(m => new Date(m.date) >= nowMeeting)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      
      upcomingMeetings.forEach(m => {
        formattedNotifs.push({
          id: `m-${m.id}`,
          bg: '#FEF3C7',
          stroke: '#D97706',
          iconType: 'calendar',
          title: `Lịch họp: "${m.title}"`,
          time: new Date(m.date).toLocaleDateString('vi-VN') + ' lúc ' + new Date(m.date).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          unread: true
        });
      });

      const sortedDocs = [...documents].sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime());
      sortedDocs.slice(0, 3).forEach(d => {
        formattedNotifs.push({
          id: `d-${d.id}`,
          bg: '#D1FAE5',
          stroke: '#059669',
          iconType: 'document',
          title: `Văn bản mới: "${d.title.slice(0, 35)}${d.title.length > 35 ? '...' : ''}"`,
          time: new Date(d.uploaded_at).toLocaleDateString('vi-VN'),
          unread: false
        });
      });

      if (formattedNotifs.length === 0) {
        formattedNotifs.push({
          id: 'fb-1',
          bg: '#E3F2FD',
          stroke: '#1565C0',
          iconType: 'check',
          title: 'Hệ thống hoạt động ổn định',
          time: 'Hôm nay',
          unread: false
        });
      }

      setDynamicNotifs(formattedNotifs.slice(0, 4));

      // Dynamic task items
      const tasks: any[] = [];
      
      if (complaintsPending.length > 0) {
        tasks.push({
          id: 't-comp',
          color: '#DC2626',
          title: `Xử lý ${complaintsPending.length} phản ánh kiến nghị chưa giải quyết`,
          badgeText: 'Cần xử lý',
          badgeClass: 'overdue'
        });
      }

      if (upcomingMeetings.length > 0) {
        tasks.push({
          id: 't-meet',
          color: '#D97706',
          title: `Chuẩn bị nội dung cho cuộc họp: "${upcomingMeetings[0].title}"`,
          badgeText: 'Đang làm',
          badgeClass: 'doing'
        });
      }

      tasks.push({
        id: 't-funds',
        color: '#D97706',
        title: 'Theo dõi tiến độ đóng các quỹ năm ' + currentYear,
        badgeText: 'Đang làm',
        badgeClass: 'doing'
      });

      tasks.push({
        id: 't-res',
        color: '#059669',
        title: 'Kiểm tra biến động nhân khẩu cư trú trên địa bàn',
        badgeText: 'Hoàn thành',
        badgeClass: 'done'
      });

      tasks.push({
        id: 't-san',
        color: '#059669',
        title: 'Giám sát hoạt động vệ sinh môi trường các ngõ xóm',
        badgeText: 'Hoàn thành',
        badgeClass: 'done'
      });

      const hiddenIds = JSON.parse(localStorage.getItem('tdp_hidden_task_ids') || '[]');
      const filteredTasks = tasks.filter(t => !hiddenIds.includes(t.id));
      setDynamicTasks(filteredTasks.slice(0, 5));

    } catch (e) {
      console.error('Failed to load dashboard data:', e);
    }
  };

  const handleHideTask = (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm('Bạn có chắc chắn muốn xóa/ẩn công việc này khỏi danh sách không?')) {
      const hiddenIds = JSON.parse(localStorage.getItem('tdp_hidden_task_ids') || '[]');
      if (!hiddenIds.includes(taskId)) {
        const updated = [...hiddenIds, taskId];
        localStorage.setItem('tdp_hidden_task_ids', JSON.stringify(updated));
        setHiddenTaskIds(updated);
        // Trigger reload to pick up new task from queue if available
        loadDashboardData();
      }
    }
  };

  const handleRestoreTasks = () => {
    if (window.confirm('Bạn có muốn hiển thị lại tất cả các công việc đã ẩn không?')) {
      localStorage.removeItem('tdp_hidden_task_ids');
      setHiddenTaskIds([]);
      setTimeout(() => {
        loadDashboardData();
      }, 50);
    }
  };

  useEffect(() => {
    loadDashboardData();
    window.addEventListener('db-changed', loadDashboardData);
    return () => window.removeEventListener('db-changed', loadDashboardData);
  }, []);

  const handleQuickAction = (tabId: string, customEvent?: string) => {
    if (isReadOnlyHome) {
      const blockedTabs = ['residents', 'residents-temp', 'residents-changes', 'finance', 'ward-funds', 'treasurer', 'sponsors', 'party-cell', 'meetings-party', 'meetings-front', 'ai-assistant', 'settings'];
      if (blockedTabs.includes(tabId) || customEvent) {
        showToast('Vai trò Trang chủ chỉ được xem, không được phép chỉnh sửa hoặc truy cập mục này!', 'warning');
        return;
      }
    }
    window.dispatchEvent(new CustomEvent('change-tab', { detail: tabId }));
    if (customEvent) {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent(customEvent));
      }, 100);
    }
  };

  // Professional Excel report exporter using ExcelJS
  const handleExportReport = async () => {
    if (isReadOnlyHome) {
      showToast('Vai trò Trang chủ không được phép xuất file!', 'warning');
      return;
    }
    try {
      const tdpNameText = localStorage.getItem('tdp_name') || 'Quảng Giao';
      const [hList, rList] = await Promise.all([
        db.getHouseholds(),
        db.getResidents()
      ]);

      const workbook = new ExcelJS.Workbook();
      
      // --- SHEET 1: DANH SÁCH HỘ GIA ĐÌNH ---
      const wsHouseholds = workbook.addWorksheet('Danh sách Hộ gia đình');

      // Title block
      wsHouseholds.mergeCells('A1:E2');
      const titleCellH = wsHouseholds.getCell('A1');
      titleCellH.value = `DANH SÁCH HỘ GIA ĐÌNH - TỔ DÂN PHỐ ${tdpNameText.toUpperCase()}`;
      titleCellH.font = { name: 'Segoe UI', size: 14, bold: true, color: { argb: 'FF0F766E' } };
      titleCellH.alignment = { vertical: 'middle', horizontal: 'center' };

      // Headers setup
      const headersH = ['STT', 'Số sổ hộ khẩu', 'Địa chỉ', 'Phân loại Hộ chính sách', 'Tổ quản lý'];
      wsHouseholds.getRow(3).height = 10;
      
      const realHeaderRowH = wsHouseholds.getRow(4);
      realHeaderRowH.height = 28;
      headersH.forEach((h, idx) => {
        const cell = realHeaderRowH.getCell(idx + 1);
        cell.value = h;
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF0F766E' }
        };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Segoe UI', size: 11 };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      });

      // Add household rows
      hList.forEach((h, index) => {
        const rowData = [
          index + 1,
          h.household_number || '',
          h.address || '',
          h.policy_type === 'poor' ? 'Hộ nghèo' : h.policy_type === 'near_poor' ? 'Hộ cận nghèo' : h.policy_type === 'policy_family' ? 'Gia đình chính sách' : 'Bình thường',
          h.group_id || ''
        ];
        const addedRow = wsHouseholds.addRow(rowData);
        addedRow.height = 22;
        addedRow.eachCell(cell => {
          cell.font = { name: 'Segoe UI', size: 10.5 };
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        });
        addedRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
        addedRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
        addedRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
      });

      // Borders for Sheet 1
      wsHouseholds.eachRow((row, rowNumber) => {
        if (rowNumber > 3) {
          row.eachCell(cell => {
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
            };
          });
        }
      });

      wsHouseholds.columns = [
        { width: 8 },  // STT
        { width: 22 }, // Số sổ hộ khẩu
        { width: 38 }, // Địa chỉ
        { width: 28 }, // Phân loại Hộ
        { width: 18 }  // Tổ quản lý
      ];

      // --- SHEET 2: DANH SÁCH NHÂN KHẨU ---
      const wsResidents = workbook.addWorksheet('Danh sách Nhân khẩu');

      // Title block
      wsResidents.mergeCells('A1:J2');
      const titleCellR = wsResidents.getCell('A1');
      titleCellR.value = `DANH SÁCH NHÂN KHẨU - TỔ DÂN PHỐ ${tdpNameText.toUpperCase()}`;
      titleCellR.font = { name: 'Segoe UI', size: 14, bold: true, color: { argb: 'FF0F766E' } };
      titleCellR.alignment = { vertical: 'middle', horizontal: 'center' };

      // Headers setup
      const headersR = ['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Quan hệ chủ hộ', 'CCCD / Định danh', 'Số điện thoại', 'Nghề nghiệp', 'Trạng thái cư trú', 'Ghi chú'];
      wsResidents.getRow(3).height = 10;
      
      const realHeaderRowR = wsResidents.getRow(4);
      realHeaderRowR.height = 28;
      headersR.forEach((h, idx) => {
        const cell = realHeaderRowR.getCell(idx + 1);
        cell.value = h;
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF0F766E' }
        };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Segoe UI', size: 11 };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      });

      // Helper date formatter
      const formatToDisplayDate = (dStr: string) => {
        return formatDateVN(dStr);
      };

      // Add resident rows
      rList.forEach((r, index) => {
        const rowData = [
          index + 1,
          r.full_name || '',
          r.gender === 'male' ? 'Nam' : r.gender === 'female' ? 'Nữ' : 'Khác',
          r.dob ? formatToDisplayDate(r.dob) : '',
          r.relationship_with_head || '',
          r.cccd || '',
          r.phone || '',
          r.occupation || '',
          r.status === 'resident' ? 'Thường trú' : r.status === 'temporary_resident' ? 'Tạm trú' : r.status === 'temporary_absent' ? 'Tạm vắng' : r.status === 'stay' ? 'Lưu trú' : 'Đã mất',
          r.notes || ''
        ];
        const addedRow = wsResidents.addRow(rowData);
        addedRow.height = 22;

        const isHead = r.is_head || r.relationship_with_head === 'Chủ hộ' || r.relationship_with_head === 'CHỦ HỘ';
        addedRow.eachCell((cell, colNumber) => {
          if (isHead) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFE6F4EA' } // Xanh lá nhạt #E6F4EA
            };
            cell.font = {
              bold: true,
              color: { argb: 'FF137333' }, // Xanh lá đậm #137333
              name: 'Segoe UI',
              size: 10.5
            };
          } else {
            cell.font = { name: 'Segoe UI', size: 10.5 };
          }
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        });

        addedRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
        addedRow.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
        addedRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
        addedRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
        addedRow.getCell(6).alignment = { vertical: 'middle', horizontal: 'center' };
        addedRow.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
        addedRow.getCell(9).alignment = { vertical: 'middle', horizontal: 'center' };
      });

      // Borders for Sheet 2
      wsResidents.eachRow((row, rowNumber) => {
        if (rowNumber > 3) {
          row.eachCell(cell => {
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
            };
          });
        }
      });

      wsResidents.columns = [
        { width: 8 },  // STT
        { width: 24 }, // Họ và tên
        { width: 12 }, // Giới tính
        { width: 15 }, // Ngày sinh
        { width: 20 }, // Quan hệ chủ hộ
        { width: 20 }, // CCCD
        { width: 18 }, // SĐT
        { width: 22 }, // Nghề nghiệp
        { width: 18 }, // Trạng thái
        { width: 25 }  // Ghi chú
      ];

      // Generate buffer and trigger download
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      
      const filenameTdp = tdpNameText.toLowerCase().replace(/\s+/g, '_');
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `bao_cao_tong_quan_tdp_${filenameTdp}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      showToast('Xuất báo cáo Excel tổng quan thành công!', 'success');
    } catch (err) {
      console.error('Failed to export data to ExcelJS:', err);
      showToast('Có lỗi xảy ra khi xuất tệp Excel.', 'danger');
    }
  };

  const getRecent6Months = () => {
    const list = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const y = d.getFullYear();
      list.push(`${m}/${y}`);
    }
    return list;
  };

  const recentMonths = getRecent6Months();

  return (
    <div className="content dash-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1, animation: 'fadeIn 0.5s ease-out' }}>
      
      {/* Greeting Banner */}
      <div className="dash-greeting-banner" style={{
        background: 'linear-gradient(135deg, #eff6ff, #f0fdf4)',
        border: '1.5px solid #bfdbfe',
        borderRadius: '16px',
        padding: '20px 24px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
        marginBottom: '16px',
        boxShadow: '0 4px 6px -1px rgba(0,0,0,0.02)'
      }}>
        <div className="dash-greeting-left" style={{ textAlign: 'left', flex: 1, minWidth: 0 }}>
          <h2 className="dash-greeting-title" style={{ fontSize: '24px', fontWeight: '800', color: '#0284c7', margin: '0 0 6px 0', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {greeting} {emoji}
          </h2>
          <p className="dash-greeting-sub" style={{ fontSize: '13px', fontWeight: '500', color: '#64748b', margin: '0 0 6px 0', lineHeight: '1.45' }}>
            Hệ thống quản lý thông tin dân cư Tổ dân phố <span style={{ color: '#2563eb', fontWeight: '700' }}>{tdpName}</span>
          </p>
          <p className="dash-greeting-wish" style={{ fontSize: '12.5px', color: '#16a34a', fontWeight: '700', margin: 0, lineHeight: '1.45' }}>
            {wish}
          </p>
        </div>
        <div className="dash-greeting-clock" style={{ textAlign: 'right', flexShrink: 0 }}>
          <div className="dash-greeting-time" style={{ fontSize: '32px', fontWeight: '800', color: '#1d4ed8', fontFamily: 'monospace', letterSpacing: '0.5px', lineHeight: 1.1 }}>
            {timeText}
          </div>
          <div className="dash-greeting-date" style={{ fontSize: '12.5px', fontWeight: '700', color: '#64748b', marginTop: '4px' }}>
            {dateText}
          </div>
        </div>
      </div>

      {/* PAGE ACTIONS BAR */}
      <div className="dash-actions-bar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <div className="dash-last-update" style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: '500' }}>
          Dữ liệu cập nhật lần cuối: {lastUpdateTime}
        </div>
        {!isReadOnlyHome && (
          <div className="dash-actions-btns" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn-secondary" onClick={() => handleQuickAction('finance')} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '8px 14px', borderRadius: '8px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
              Quản lý thu chi
            </button>
            <button className="btn-primary" onClick={() => handleQuickAction('residents', 'open-add-resident-modal')} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '8px 14px', borderRadius: '8px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
              <svg width="14" height="14" fill="none" stroke="white" viewBox="0 0 24 24" strokeWidth="2"><path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg>
              Thêm nhân khẩu mới
            </button>
          </div>
        )}
      </div>

      {/* ROW 1: 6 STATS CARDS */}
      <div className="stats-grid">
        
        {/* Card 1: Hộ gia đình */}
        <div className="stat-card">
          <div className="label"><span className="dot" style={{ background: '#1565C0' }}></span>Tổng số hộ</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="value">{formatNumber(stats.totalHouseholds)}</div>
            <div className="icon-wrap" style={{ background: '#E3F2FD' }}>
              <svg width="18" height="18" fill="none" stroke="#1565C0" viewBox="0 0 24 24" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" /><polyline points="9,22 9,12 15,12 15,22" /></svg>
            </div>
          </div>
          <div className="change up">
            {stats.newHouseholds30Days > 0 ? `▲ +${formatNumber(stats.newHouseholds30Days)} trong 30 ngày qua` : 'Không tăng giảm trong 30 ngày'}
          </div>
        </div>

        {/* Card 2: Nhân khẩu */}
        <div className="stat-card">
          <div className="label"><span className="dot" style={{ background: '#2E7D32' }}></span>Nhân khẩu</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="value">{formatNumber(stats.totalResidents)}</div>
            <div className="icon-wrap" style={{ background: '#E8F5E9' }}>
              <svg width="18" height="18" fill="none" stroke="#2E7D32" viewBox="0 0 24 24" strokeWidth="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>
            </div>
          </div>
          <div className="change up">
            {stats.newResidents30Days > 0 ? `▲ +${formatNumber(stats.newResidents30Days)} trong 30 ngày qua` : 'Không tăng giảm trong 30 ngày'}
          </div>
        </div>

        {/* Card 3: Nam / Nữ */}
        <div className="stat-card">
          <div className="label"><span className="dot" style={{ background: '#1976D2' }}></span>Nam / Nữ</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ textAlign: 'left' }}>
              <div className="value" style={{ fontSize: '18px', color: '#1976D2' }}>{formatNumber(stats.maleCount)}</div>
              <div className="value" style={{ fontSize: '18px', color: '#D81B60', marginTop: '2px' }}>{formatNumber(stats.femaleCount)}</div>
            </div>
            <div className="icon-wrap" style={{ background: '#EDE7F6' }}>
              <svg width="18" height="18" fill="none" stroke="#7B1FA2" viewBox="0 0 24 24" strokeWidth="2"><circle cx="12" cy="8" r="4" /><path d="M20 21a8 8 0 10-16 0" /></svg>
            </div>
          </div>
          <div className="change neutral">{stats.malePercent}% / {stats.femalePercent}%</div>
        </div>

        {/* Card 4: Đảng viên */}
        <div className="stat-card">
          <div className="label"><span className="dot" style={{ background: '#E65100' }}></span>Đảng viên</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="value">{formatNumber(stats.totalPartyMembers)}</div>
            <div className="icon-wrap" style={{ background: '#FBE9E7' }}>
              <svg width="18" height="18" fill="none" stroke="#E65100" viewBox="0 0 24 24" strokeWidth="2"><polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26 12,2" /></svg>
            </div>
          </div>
          <div className="change neutral">Chính thức: {formatNumber(stats.officialPartyMembers)} | Dự bị: {formatNumber(stats.probationPartyMembers)}</div>
        </div>

        {/* Card 5: Cao tuổi / Trẻ em */}
        <div className="stat-card">
          <div className="label"><span className="dot" style={{ background: '#6A1B9A' }}></span>Cao tuổi / Trẻ em</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ textAlign: 'left' }}>
              <div className="value" style={{ fontSize: '18px', color: '#6A1B9A' }}>{formatNumber(stats.seniorCount)}</div>
              <div className="value" style={{ fontSize: '18px', color: '#0277BD', marginTop: '2px' }}>{formatNumber(stats.childCount)}</div>
            </div>
            <div className="icon-wrap" style={{ background: '#F3E5F5' }}>
              <svg width="18" height="18" fill="none" stroke="#6A1B9A" viewBox="0 0 24 24" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
            </div>
          </div>
          <div className="change neutral">{stats.seniorPercent}% / {stats.childPercent}%</div>
        </div>

        {/* Card 6: Hộ nghèo / Cận nghèo */}
        <div className="stat-card">
          <div className="label"><span className="dot" style={{ background: '#C62828' }}></span>Hộ nghèo / Cận nghèo</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ textAlign: 'left' }}>
              <div className="value" style={{ fontSize: '18px', color: '#C62828' }}>{formatNumber(stats.poorHouseholds)}</div>
              <div className="value" style={{ fontSize: '18px', color: '#E65100', marginTop: '2px' }}>{formatNumber(stats.nearPoorHouseholds)}</div>
            </div>
            <div className="icon-wrap" style={{ background: '#FFEBEE' }}>
              <svg width="18" height="18" fill="none" stroke="#C62828" viewBox="0 0 24 24" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
            </div>
          </div>
          <div className="change neutral">{stats.poorPercent}% / {stats.nearPoorPercent}% tổng hộ</div>
        </div>

      </div>

      {/* ROW 2: BIẾN ĐỘNG DÂN CƯ CHART & HỘ NGHÈO DONUT CHART */}
      <div className="dash-grid">
        
        {/* Biến động dân cư */}
        <div className="card-gov">
          <div className="card-gov-header">
            <div className="card-title"><span className="title-dot"></span>Biến động dân cư 6 tháng gần nhất</div>
            <div className="view-all" onClick={() => handleQuickAction('residents')}>Xem chi tiết →</div>
          </div>
          <div className="card-gov-body">
            <div className="chart-area" style={{ height: '160px', display: 'flex', alignItems: 'flex-end', gap: '6px', padding: '0 4px' }}>
              {chartData.map((month, idx) => {
                const maxVal = Math.max(...chartData.map(m => Math.max(m.moveIn, m.moveOut, m.birth, m.death)), 5);
                const getBarHeight = (val: number) => {
                  if (val === 0) return '0%';
                  return `${(val / maxVal) * 85 + 15}%`;
                };
                return (
                  <div key={idx} className="chart-bar-group">
                    <div className="chart-bar" style={{ height: getBarHeight(month.moveIn), background: '#1565C0' }} title={`Chuyển đến: ${month.moveIn}`}></div>
                    <div className="chart-bar" style={{ height: getBarHeight(month.moveOut), background: '#2E7D32' }} title={`Chuyển đi: ${month.moveOut}`}></div>
                    <div className="chart-bar" style={{ height: getBarHeight(month.birth), background: '#F97316' }} title={`Sinh: ${month.birth}`}></div>
                    <div className="chart-bar" style={{ height: getBarHeight(month.death), background: '#DC2626' }} title={`Tử: ${month.death}`}></div>
                  </div>
                );
              })}
            </div>
            {/* Chart Labels */}
            <div className="chart-labels" style={{ display: 'flex', gap: '6px', marginTop: '8px', padding: '0 4px' }}>
              {recentMonths.map((m, idx) => (
                <div key={idx} className="chart-label" style={{ flex: 1, textAlign: 'center', fontSize: '9.5px', color: 'var(--text-muted)' }}>{m}</div>
              ))}
            </div>
            {/* Chart Legends */}
            <div className="chart-legend" style={{ display: 'flex', gap: '12px', marginTop: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <div className="legend-item" style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-secondary)' }}><div className="legend-dot" style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#1565C0' }}></div>Chuyển đến</div>
              <div className="legend-item" style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-secondary)' }}><div className="legend-dot" style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#2E7D32' }}></div>Chuyển đi</div>
              <div className="legend-item" style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-secondary)' }}><div className="legend-dot" style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#F97316' }}></div>Sinh</div>
              <div className="legend-item" style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-secondary)' }}><div className="legend-dot" style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#DC2626' }}></div>Tử</div>
            </div>
          </div>
        </div>

        {/* Tình hình hộ nghèo */}
        <div className="card-gov">
          <div className="card-gov-header">
            <div className="card-title"><span className="title-dot" style={{ background: '#C62828' }}></span>Tình hình hộ nghèo</div>
            <div className="view-all" onClick={() => handleQuickAction('policy')}>Xem chi tiết →</div>
          </div>
          <div className="card-gov-body">
            <div className="donut-area" style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
              <svg className="donut-svg" width="110" height="110" viewBox="0 0 110 110" style={{ flexShrink: 0 }}>
                <circle cx="55" cy="55" r="40" fill="none" stroke="#F1F5F9" strokeWidth="18" />
                <circle cx="55" cy="55" r="40" fill="none" stroke="#C62828" strokeWidth="18" strokeDasharray={donutData.poorStroke} strokeDashoffset={donutData.poorOffset} transform="rotate(-90 55 55)" />
                <circle cx="55" cy="55" r="40" fill="none" stroke="#F97316" strokeWidth="18" strokeDasharray={donutData.nearPoorStroke} strokeDashoffset={donutData.nearPoorOffset} transform="rotate(-90 55 55)" />
                <circle cx="55" cy="55" r="40" fill="none" stroke="#EAB308" strokeWidth="18" strokeDasharray={donutData.otherStroke} strokeDashoffset={donutData.otherOffset} transform="rotate(-90 55 55)" />
                <circle cx="55" cy="55" r="40" fill="none" stroke="#22C55E" strokeWidth="18" strokeDasharray={donutData.normalStroke} strokeDashoffset={donutData.normalOffset} transform="rotate(-90 55 55)" />
                <text x="55" y="50" textAnchor="middle" fontSize="13" fontWeight="700" fill="#1A2332">{formatNumber(stats.totalHouseholds)}</text>
                <text x="55" y="64" textAnchor="middle" fontSize="9" fill="#64748B">hộ</text>
              </svg>
              <div className="donut-legend" style={{ flex: 1 }}>
                <div className="donut-legend-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div className="dli-left" style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', color: 'var(--text-secondary)' }}><div className="dli-dot" style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#C62828' }}></div>Hộ nghèo</div>
                  <div className="dli-right" style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>{formatNumber(donutData.poorH)} <span style={{ fontSize: '10px', fontWeight: '400', color: '#64748B' }}>({donutData.poorPctStr})</span></div>
                </div>
                <div className="donut-legend-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div className="dli-left" style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', color: 'var(--text-secondary)' }}><div className="dli-dot" style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#F97316' }}></div>Cận nghèo</div>
                  <div className="dli-right" style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>{formatNumber(donutData.nearPoorH)} <span style={{ fontSize: '10px', fontWeight: '400', color: '#64748B' }}>({donutData.nearPoorPctStr})</span></div>
                </div>
                <div className="donut-legend-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div className="dli-left" style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', color: 'var(--text-secondary)' }}><div className="dli-dot" style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#EAB308' }}></div>Hộ chính sách</div>
                  <div className="dli-right" style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>{formatNumber(donutData.otherH)} <span style={{ fontSize: '10px', fontWeight: '400', color: '#64748B' }}>({donutData.otherPctStr})</span></div>
                </div>
                <div className="donut-legend-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div className="dli-left" style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', color: 'var(--text-secondary)' }}><div className="dli-dot" style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#22C55E' }}></div>Hộ còn lại</div>
                  <div className="dli-right" style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>{formatNumber(donutData.normalH)} <span style={{ fontSize: '10px', fontWeight: '400', color: '#64748B' }}>({donutData.normalPctStr})</span></div>
                </div>
              </div>
            </div>
            <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px dashed #E2E8F0' }}>
              <div style={{ fontSize: '12px', fontWeight: '700', color: '#64748B', marginBottom: '12px', textTransform: 'uppercase' }}>Độ hoàn thiện dữ liệu</div>
              <div className="progress-item" style={{ marginBottom: '12px' }}>
                <div className="progress-info" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                  <span className="p-label" style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: '500' }}>Nhân khẩu có CCCD/SĐT</span>
                  <span className="p-val" style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>{stats.reviewedPercent}%</span>
                </div>
                <div className="progress-bar" style={{ height: '6px', background: '#E2E8F0', borderRadius: '3px', overflow: 'hidden' }}>
                  <div className="progress-fill" style={{ width: `${stats.reviewedPercent}%`, background: '#1565C0', height: '100%' }}></div>
                </div>
              </div>
              <div className="progress-item">
                <div className="progress-info" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                  <span className="p-label" style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: '500' }}>Hộ đã xác định Chủ hộ</span>
                  <span className="p-val" style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>{stats.supportPercent}%</span>
                </div>
                <div className="progress-bar" style={{ height: '6px', background: '#E2E8F0', borderRadius: '3px', overflow: 'hidden' }}>
                  <div className="progress-fill" style={{ width: `${stats.supportPercent}%`, background: '#2E7D32', height: '100%' }}></div>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* PHÂN LOẠI MỨC THU NHẬP HỘ GIA ĐÌNH (NỘI BỘ TDP) */}
      <div className="card-gov" style={{ marginBottom: '16px' }}>
        <div className="card-gov-header">
          <div className="card-title">
            <span className="title-dot" style={{ background: '#047857' }}></span>
            Phân loại mức thu nhập hộ gia đình (nội bộ TDP)
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: '600', color: '#7c3aed', background: '#faf5ff', padding: '3px 10px', borderRadius: '999px', border: '1px solid #d8b4fe' }}>
              ✈️ Đi làm ăn xa: {formatNumber(incomeStats.awayHouseholds)} hộ ({formatNumber(incomeStats.absentResidents)} người vắng)
            </span>
            <span style={{ fontSize: '12px', fontWeight: '600', color: '#b45309', background: '#fffbeb', padding: '3px 10px', borderRadius: '999px', border: '1px solid #fde68a' }}>
              🎁 Quà năm {currentYear}: {formatNumber(incomeStats.totalGiftsThisYear)} lượt ({formatNumber(incomeStats.householdsWithGiftsThisYear)} hộ)
            </span>
            {incomeStats.estimatedCount > 0 && (
              <span style={{ fontSize: '12px', fontWeight: '600', color: '#047857', background: '#ecfdf5', padding: '3px 10px', borderRadius: '999px', border: '1px solid #a7f3d0' }}>
                Thu nhập BQ ước tính: {formatNumber(incomeStats.avgEstimatedIncome)} đ/người/tháng ({formatNumber(incomeStats.estimatedCount)} hộ)
              </span>
            )}
            <div className="view-all" onClick={() => handleQuickAction('households')}>Cập nhật theo hộ →</div>
          </div>
        </div>
        <div className="card-gov-body" style={{ padding: '14px 18px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '10px' }}>
            {INCOME_LEVELS.map(lvl => {
              const count = incomeStats[lvl.value];
              const totalActive = Math.max(1, incomeStats.good + incomeStats.fair + incomeStats.average + incomeStats.near_poor + incomeStats.poor + incomeStats.unclassified);
              const pct = ((count / totalActive) * 100).toFixed(1);
              return (
                <div
                  key={lvl.value}
                  title={lvl.hint}
                  style={{
                    backgroundColor: lvl.bg,
                    border: `1px solid ${lvl.border}`,
                    borderRadius: '10px',
                    padding: '10px 12px',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontSize: '11.5px', fontWeight: '600', color: lvl.color, marginBottom: '4px' }}>
                    {lvl.label}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '6px' }}>
                    <span style={{ fontSize: '20px', fontWeight: '800', color: lvl.color }}>{formatNumber(count)}</span>
                    <span style={{ fontSize: '11px', fontWeight: '600', color: '#64748b' }}>{pct}%</span>
                  </div>
                </div>
              );
            })}
            <div
              title="Các hộ chưa chọn phân loại mức thu nhập"
              style={{
                backgroundColor: '#f8fafc',
                border: '1px dashed #cbd5e1',
                borderRadius: '10px',
                padding: '10px 12px',
                textAlign: 'left',
              }}
            >
              <div style={{ fontSize: '11.5px', fontWeight: '600', color: '#64748b', marginBottom: '4px' }}>
                Chưa phân loại
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '6px' }}>
                <span style={{ fontSize: '20px', fontWeight: '800', color: '#475569' }}>{formatNumber(incomeStats.unclassified)}</span>
                <span style={{ fontSize: '11px', fontWeight: '600', color: '#64748b' }}>
                  {((incomeStats.unclassified / Math.max(1, incomeStats.good + incomeStats.fair + incomeStats.average + incomeStats.near_poor + incomeStats.poor + incomeStats.unclassified)) * 100).toFixed(1)}%
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ROW 3: THREE CARDS */}
      <div className="dash-grid-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', marginBottom: '16px' }}>
        
        {/* 1. THÔNG BÁO MỚI */}
        <div className="card-gov">
          <div className="card-gov-header">
            <div className="card-title"><span className="title-dot" style={{ background: '#6A1B9A' }}></span>Thông báo mới</div>
            <div className="view-all" onClick={() => handleQuickAction('complaints')}>Xem tất cả →</div>
          </div>
          <div className="card-gov-body" style={{ padding: '8px 18px' }}>
            <div className="notif-list">
              {dynamicNotifs.map(n => (
                <div key={n.id} className="notif-item" style={{ display: 'flex', gap: '12px', padding: '11px 0', borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                  <div className="notif-icon-wrap" style={{ width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: n.bg, flexShrink: 0 }}>
                    {n.iconType === 'complaint' && (
                      <svg width="14" height="14" fill="none" stroke={n.stroke} strokeWidth="2" viewBox="0 0 24 24"><polygon points="3,11 22,2 13,21 11,13 3,11" /></svg>
                    )}
                    {n.iconType === 'document' && (
                      <svg width="14" height="14" fill="none" stroke={n.stroke} strokeWidth="2" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14,2 14,8 20,8" /></svg>
                    )}
                    {n.iconType === 'check' && (
                      <svg width="14" height="14" fill="none" stroke={n.stroke} strokeWidth="2" viewBox="0 0 24 24"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" /></svg>
                    )}
                    {n.iconType === 'calendar' && (
                      <svg width="14" height="14" fill="none" stroke={n.stroke} strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                    )}
                  </div>
                  <div className="notif-content" style={{ flex: 1 }}>
                    <div className="notif-title" style={{ fontSize: '12.5px', fontWeight: '500', color: 'var(--text-primary)', lineHeight: '1.4' }}>{n.title}</div>
                    <div className="notif-time" style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '3px' }}>{n.time}</div>
                  </div>
                  {n.unread && <span className="notif-dot-unread" style={{ width: '7px', height: '7px', background: '#1565C0', borderRadius: '50%', marginLeft: 'auto', marginTop: '3px', flexShrink: 0 }}></span>}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 2. CÔNG VIỆC CẦN LÀM */}
        <div className="card-gov">
          <div className="card-gov-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="title-dot" style={{ background: '#E65100' }}></span>
              Công việc cần làm
              {isAdmin && hiddenTaskIds.length > 0 && (
                <button 
                  onClick={handleRestoreTasks} 
                  title="Khôi phục các công việc đã ẩn"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer',
                    fontSize: '11px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontWeight: '600',
                    marginLeft: '8px',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    backgroundColor: '#f1f5f9'
                  }}
                  onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#e2e8f0'}
                  onMouseOut={(e) => e.currentTarget.style.backgroundColor = '#f1f5f9'}
                >
                  🔄 Khôi phục
                </button>
              )}
            </div>
            <div className="view-all" onClick={() => handleQuickAction('regulations')}>Xem tất cả →</div>
          </div>
          <div className="card-gov-body" style={{ padding: '8px 18px' }}>
            {dynamicTasks.map(t => {
              const tabIdMap: Record<string, string> = {
                't-comp': 'complaints',
                't-meet': 'meetings',
                't-funds': 'finance',
                't-res': 'residents',
                't-san': 'environment'
              };
              const targetTab = tabIdMap[t.id];
              return (
                <div 
                  key={t.id} 
                  className="task-item" 
                  onClick={() => targetTab && handleQuickAction(targetTab)}
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '10px', 
                    padding: '10px 12px', 
                    borderBottom: '1px solid var(--border)',
                    cursor: targetTab ? 'pointer' : 'default',
                    transition: 'background 0.2s',
                    borderRadius: '8px',
                    margin: '2px 0'
                  }}
                  onMouseOver={(e) => { if (targetTab) e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
                  onMouseOut={(e) => { if (targetTab) e.currentTarget.style.backgroundColor = 'transparent'; }}
                >
                  <div className="task-status" style={{ width: '8px', height: '8px', borderRadius: '50%', background: t.color, flexShrink: 0 }}></div>
                  <div className="task-title" style={{ fontSize: '12.5px', color: 'var(--text-primary)', flex: 1, textAlign: 'left' }}>{t.title}</div>
                  <span className={`task-badge ${t.badgeClass}`} style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10.5px', fontWeight: '600' }}>{t.badgeText}</span>
                  {isAdmin && (
                    <button 
                      onClick={(e) => handleHideTask(t.id, e)} 
                      title="Xóa/Ẩn công việc này"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#ef4444',
                        cursor: 'pointer',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        padding: '4px 8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '4px',
                        marginLeft: '6px',
                        transition: 'background 0.2s'
                      }}
                      onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#fee2e2'}
                      onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      ✕
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 3. THAO TÁC NHANH & THỐNG KÊ NHANH */}
        <div className="card-gov">
          <div className="card-gov-header">
            <div className="card-title"><span className="title-dot" style={{ background: '#2E7D32' }}></span>Thao tác nhanh</div>
          </div>
          <div className="card-gov-body">
            
            {/* Quick action grid */}
            <div className="quick-grid">
              <div className="quick-btn" onClick={() => handleQuickAction('households')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '14px 8px', background: 'var(--bg-main)', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s', border: '1px solid transparent' }}>
                <div className="q-icon" style={{ background: '#E3F2FD', width: '36px', height: '36px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" fill="none" stroke="#1565C0" strokeWidth="2" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                </div>
                <div className="q-label" style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: '1.3' }}>Thêm hộ mới</div>
              </div>
              <div className="quick-btn" onClick={() => handleQuickAction('residents')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '14px 8px', background: 'var(--bg-main)', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s', border: '1px solid transparent' }}>
                <div className="q-icon" style={{ background: '#E8F5E9', width: '36px', height: '36px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" fill="none" stroke="#2E7D32" strokeWidth="2" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="23" y1="11" x2="17" y2="11" /><line x1="20" y1="8" x2="20" y2="14" /></svg>
                </div>
                <div className="q-label" style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: '1.3' }}>Thêm nhân khẩu</div>
              </div>
              <div className="quick-btn" onClick={() => handleQuickAction('residents')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '14px 8px', background: 'var(--bg-main)', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s', border: '1px solid transparent' }}>
                <div className="q-icon" style={{ background: '#FBE9E7', width: '36px', height: '36px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" fill="none" stroke="#E65100" strokeWidth="2" viewBox="0 0 24 24"><polyline points="23,6 13.5,15.5 8.5,10.5 1,18" /></svg>
                </div>
                <div className="q-label" style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: '1.3' }}>Biến động dân cư</div>
              </div>
              <div className="quick-btn" onClick={() => handleQuickAction('meetings-minutes')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '14px 8px', background: 'var(--bg-main)', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s', border: '1px solid transparent' }}>
                <div className="q-icon" style={{ background: '#F3E5F5', width: '36px', height: '36px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" fill="none" stroke="#6A1B9A" strokeWidth="2" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14,2 14,8 20,8" /></svg>
                </div>
                <div className="q-label" style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: '1.3' }}>Lập biên bản họp</div>
              </div>
              <div className="quick-btn" onClick={() => handleQuickAction('finance')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '14px 8px', background: 'var(--bg-main)', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s', border: '1px solid transparent' }}>
                <div className="q-icon" style={{ background: '#E8F5E9', width: '36px', height: '36px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" fill="none" stroke="#2E7D32" strokeWidth="2" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" /></svg>
                </div>
                <div className="q-label" style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: '1.3' }}>Thu chi</div>
              </div>
              <div className="quick-btn" onClick={() => handleQuickAction('documents')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '14px 8px', background: 'var(--bg-main)', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s', border: '1px solid transparent' }}>
                <div className="q-icon" style={{ background: '#FFF9C4', width: '36px', height: '36px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" fill="none" stroke="#F59E0B" strokeWidth="2" viewBox="0 0 24 24"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0" /></svg>
                </div>
                <div className="q-label" style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: '1.3' }}>Báo cáo thông báo</div>
              </div>
              <div className="quick-btn" onClick={() => handleQuickAction('complaints')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '14px 8px', background: 'var(--bg-main)', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s', border: '1px solid transparent' }}>
                <div className="q-icon" style={{ background: '#FEE2E2', width: '36px', height: '36px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" fill="none" stroke="#DC2626" strokeWidth="2" viewBox="0 0 24 24"><polygon points="3,11 22,2 13,21 11,13 3,11" /></svg>
                </div>
                <div className="q-label" style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: '1.3' }}>Phản ánh mới</div>
              </div>
              {!isReadOnlyHome && (
                <div className="quick-btn" onClick={handleExportReport} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '14px 8px', background: 'var(--bg-main)', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s', border: '1px solid transparent' }}>
                  <div className="q-icon" style={{ background: '#E0F2FE', width: '36px', height: '36px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="18" height="18" fill="none" stroke="#0284C7" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  </div>
                  <div className="q-label" style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: '1.3' }}>Xuất Excel</div>
                </div>
              )}
            </div>

            {/* Quick statistics table */}
            <div style={{ marginTop: '14px', borderTop: '1px solid #E2E8F0', paddingTop: '12px' }}>
              <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#1A2332', marginBottom: '8px', textAlign: 'left' }}>Thống kê nhanh</div>
              <table className="mini-table" style={{ fontSize: '11.5px', width: '100%' }}>
                <tbody>
                  <tr>
                    <td style={{ color: '#64748B', textAlign: 'left', padding: '6px 8px' }}>Hộ đăng ký tạm trú</td>
                    <td style={{ fontWeight: '600', textAlign: 'right', padding: '6px 8px' }}>{stats.temporaryResidentCount}</td>
                  </tr>
                  <tr>
                    <td style={{ color: '#7c3aed', textAlign: 'left', padding: '6px 8px', fontWeight: '600' }}>✈️ Hộ đi làm ăn xa (vắng cả nhà)</td>
                    <td style={{ fontWeight: '700', textAlign: 'right', padding: '6px 8px', color: '#7c3aed' }}>{formatNumber(incomeStats.awayHouseholds)} hộ</td>
                  </tr>
                  <tr>
                    <td style={{ color: '#64748B', textAlign: 'left', padding: '6px 8px' }}>Nhân khẩu vắng mặt tại địa phương</td>
                    <td style={{ fontWeight: '600', textAlign: 'right', padding: '6px 8px', color: '#6b21a8' }}>{formatNumber(incomeStats.absentResidents)} người</td>
                  </tr>
                  <tr>
                    <td style={{ color: '#64748B', textAlign: 'left', padding: '6px 8px' }}>Hộ chuyển đi tháng này</td>
                    <td style={{ fontWeight: '600', textAlign: 'right', padding: '6px 8px' }}>{stats.temporaryAbsentCount}</td>
                  </tr>
                  <tr>
                    <td style={{ color: '#64748B', textAlign: 'left', padding: '6px 8px' }}>Trẻ em mới khai sinh</td>
                    <td style={{ fontWeight: '600', textAlign: 'right', padding: '6px 8px' }}>{stats.birthCount}</td>
                  </tr>
                  <tr>
                    <td style={{ textAlign: 'left', padding: '6px 8px', color: '#DC2626' }}>Người quá cố</td>
                    <td style={{ fontWeight: '600', textAlign: 'right', padding: '6px 8px', color: '#DC2626' }}>{stats.deceasedCount}</td>
                  </tr>
                </tbody>
              </table>
            </div>

          </div>
        </div>

      </div>

    </div>
  );
};

export default Dashboard;
