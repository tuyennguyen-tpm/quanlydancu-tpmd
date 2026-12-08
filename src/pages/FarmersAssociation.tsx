import { useState, useEffect, useMemo } from 'react';
import { db } from '../services/db';
import type { Resident, Household, HouseholdAgriData } from '../types';
import { Search, Sprout, Users, Phone, FileDown, Printer, UserPlus, Fish, Edit2, X } from 'lucide-react';
import { showToast } from '../utils/toast';
import ExcelJS from 'exceljs';

const currentYear = new Date().getFullYear();

const FarmersAssociation = () => {
  const [members, setMembers] = useState<Resident[]>([]);
  const [allResidents, setAllResidents] = useState<Resident[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [residentSearchQuery, setResidentSearchQuery] = useState('');

  // Tab & Agricultural/Fisheries state
  const [activeTab, setActiveTab] = useState<'members' | 'agri'>('members');
  const [agriSearch, setAgriSearch] = useState('');
  const [agriSectorFilter, setAgriSectorFilter] = useState<'all_recorded' | 'all_households' | 'cropping' | 'livestock' | 'fisheries' | 'unrecorded'>('all_recorded');
  const [editingAgriHousehold, setEditingAgriHousehold] = useState<Household | null>(null);
  const [agriForm, setAgriForm] = useState<HouseholdAgriData>({});
  const [isSavingAgri, setIsSavingAgri] = useState(false);

  const savedGroups = localStorage.getItem('tdp_groups_config');
  const groupsList = savedGroups ? JSON.parse(savedGroups) : ['Tổ Việt Trung', 'Tổ 4', 'Tổ 5', 'Tổ 6', 'Tổ 7', 'Tổ 8', 'Tổ 9'];

  const loadData = async () => {
    try {
      const [residents, hhList] = await Promise.all([
        db.getResidents(),
        db.getHouseholds()
      ]);
      setAllResidents(residents);
      setHouseholds(hhList);
      const ndMembers = residents.filter(r => {
        if (r.status === 'deceased') return false;
        const membership = r.association_membership || '';
        return membership.split(',').map(s => s.trim()).filter(Boolean).includes('nd');
      });
      setMembers(ndMembers);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadData();
    window.addEventListener('db-changed', loadData);
    return () => window.removeEventListener('db-changed', loadData);
  }, []);

  const residentSearchResults = useMemo(() => {
    if (residentSearchQuery.trim().length < 2) return [];
    return allResidents.filter(r => {
      if (r.status === 'deceased') return false;
      const codes = (r.association_membership || '').split(',').map(s => s.trim()).filter(Boolean);
      if (codes.includes('nd')) return false;
      return r.full_name.toLowerCase().includes(residentSearchQuery.toLowerCase());
    }).slice(0, 5);
  }, [residentSearchQuery, allResidents]);

  const filteredMembers = members.filter(m => {
    const matchSearch = m.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        (m.phone && m.phone.includes(searchQuery));
    if (!matchSearch) return false;
    if (groupFilter === 'all') return true;
    const hh = households.find(h => h.id === m.household_id);
    if (!hh || !hh.self_management_group) return false;
    return hh.self_management_group.trim().toLowerCase() === groupFilter.trim().toLowerCase();
  });

  const getAge = (dob: string) => {
    if (!dob) return '—';
    const year = parseInt(dob.substring(0, 4));
    return isNaN(year) ? '—' : `${currentYear - year}`;
  };

  const currentRole = localStorage.getItem('current_role') || 'demo';
  const isGuest = localStorage.getItem('guest_mode') === 'true';
  const isDemoRole = currentRole === 'demo' || currentRole === 'trang_chu';
  const isCanBoChung = currentRole === 'nong_dan' || currentRole === 'admin' || currentRole === 'to_truong' || currentRole === 'all' || currentRole === 'can_bo_chung';
  const canPrintExport = isCanBoChung && !isDemoRole && localStorage.getItem('guest_mode') !== 'true';

  const handleAddMember = async (resident: Resident) => {
    if (isGuest) {
      alert('Tài khoản của bạn không có quyền sửa đổi danh sách!');
      return;
    }
    try {
      const currentCodes = (resident.association_membership || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
        
      if (!currentCodes.includes('nd')) {
        currentCodes.push('nd');
      }
      
      const updatedResident = {
        ...resident,
        association_membership: currentCodes.join(',')
      };
      
      await db.saveResident(updatedResident);
      setResidentSearchQuery(''); // clear search
      loadData();
      
      // Trigger a custom event to notify other components of database change
      window.dispatchEvent(new Event('db-changed'));
    } catch (err: any) {
      console.error(err);
      alert(`Có lỗi xảy ra khi thêm hội viên: ${err.message || err}`);
    }
  };

  const handleRemoveMember = async (resident: Resident) => {
    if (isGuest) {
      alert('Tài khoản của bạn không có quyền sửa đổi danh sách!');
      return;
    }
    if (!window.confirm(`Bạn có chắc chắn muốn cho hội viên "${resident.full_name}" thôi tham gia Chi hội Nông dân?`)) {
      return;
    }
    try {
      const currentCodes = (resident.association_membership || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
        
      const updatedCodes = currentCodes.filter(c => c !== 'nd');
      
      const updatedResident = {
        ...resident,
        association_membership: updatedCodes.join(',')
      };
      
      await db.saveResident(updatedResident);
      loadData();
      
      // Trigger custom event
      window.dispatchEvent(new Event('db-changed'));
    } catch (err: any) {
      console.error(err);
      alert(`Có lỗi xảy ra khi rút tên hội viên: ${err.message || err}`);
    }
  };

  // Printer function
  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const tdpName = localStorage.getItem('tdp_name') || 'Quảng Giao';
    const wardName = localStorage.getItem('ward_name') || 'Phường Nam Sầm Sơn';
    const currentGroup = groupFilter === 'all' ? 'Tất cả các tổ' : groupFilter;

    let rowsHtml = '';
    filteredMembers.forEach((m, idx) => {
      const dobFormatted = m.dob ? m.dob.split('-').reverse().join('/') : '—';
      const age = getAge(m.dob);
      const statusText = m.status === 'resident' ? 'Thường trú' : m.status === 'temporary_resident' ? 'Tạm trú' : m.status === 'temporary_absent' ? 'Tạm vắng' : m.status;
      rowsHtml += `
        <tr>
          <td style="text-align: center; padding: 8px; border: 1px solid #000;">${idx + 1}</td>
          <td style="padding: 8px; border: 1px solid #000; font-weight: bold; white-space: nowrap;">${m.full_name}</td>
          <td style="text-align: center; padding: 8px; border: 1px solid #000;">${dobFormatted}</td>
          <td style="text-align: center; padding: 8px; border: 1px solid #000;">${age}</td>
          <td style="text-align: center; padding: 8px; border: 1px solid #000;">${m.phone || ''}</td>
          <td style="padding: 8px; border: 1px solid #000;">${m.occupation || ''}</td>
          <td style="padding: 8px; border: 1px solid #000;">${m.permanent_address || ''}</td>
          <td style="text-align: center; padding: 8px; border: 1px solid #000;">${statusText}</td>
        </tr>
      `;
    });

    const htmlContent = `
      <html>
        <head>
          <title>DANH SÁCH CHI HỘI VIÊN NÔNG DÂN</title>
          <style>
            @media print {
              @page {
                size: A4 portrait;
                margin-top: 20mm;
                margin-bottom: 20mm;
                margin-left: 20mm;
                margin-right: 15mm;
              }
              body { margin: 0; padding: 0; }
            }
            body { font-family: "Times New Roman", Times, serif; font-size: 12pt; padding: 20px; color: #000; }
            h2 { text-transform: uppercase; color: #000; margin-bottom: 5px; font-size: 15pt; font-weight: bold; text-align: center; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 11pt; border: 1.5px solid #000; }
            th, td { border: 1px solid #000 !important; padding: 6px 8px; text-align: left; }
            th { font-weight: bold; text-align: center; background-color: #f3f4f6; }
          </style>
        </head>
        <body>
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px;">
            <div>
              <h3 style="margin: 0; text-transform: uppercase; font-size: 12pt;">UBND ${(wardName.toLowerCase().startsWith('phường') ? wardName : 'Phường ' + wardName).toUpperCase()}</h3>
              <h4 style="margin: 5px 0 0 0; text-decoration: underline; font-size: 12pt;">TỔ DÂN PHỐ ${tdpName.toUpperCase()}</h4>
            </div>
            <div style="text-align: right;">
              <p style="margin: 0; font-style: italic; font-size: 11pt;">Ngày in: ${new Date().toLocaleDateString('vi-VN')}</p>
            </div>
          </div>
          
          <h2 style="margin-top: 30px; text-align: center;">DANH SÁCH CHI HỘI VIÊN NÔNG DÂN</h2>
          <p style="text-align: center; font-style: italic; margin-top: 5px; margin-bottom: 25px;">Tổ/Nhóm: ${currentGroup}</p>
          
          <table>
            <thead>
              <tr>
                <th style="width: 5%">STT</th>
                <th style="width: 20%">Họ và tên</th>
                <th style="width: 12%">Ngày sinh</th>
                <th style="width: 8%">Tuổi</th>
                <th style="width: 13%">Điện thoại</th>
                <th style="width: 15%">Nghề nghiệp</th>
                <th style="width: 17%">Địa chỉ</th>
                <th style="width: 10%">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <div style="display: flex; justify-content: space-between; margin-top: 40px; font-size: 12pt; page-break-inside: avoid;">
            <div style="width: 40%; text-align: center;">
              <p style="font-weight: bold; margin-bottom: 60px;">CHI HỘI TRƯỞNG</p>
              <p style="font-style: italic; color: #555;">(Ký, ghi rõ họ tên)</p>
            </div>
            <div style="width: 45%; text-align: center;">
              <p style="font-weight: bold; margin-bottom: 60px;">TỔ TRƯỞNG TỔ DÂN PHỐ</p>
              <p style="font-style: italic; color: #555;">(Ký, ghi rõ họ tên)</p>
            </div>
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  };

  // Excel export function
  const handleExportExcel = async () => {
    try {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('HoiVienNongDan');

      const headers = ['STT', 'Họ và tên', 'Ngày sinh', 'Tuổi', 'Điện thoại', 'Nghề nghiệp', 'Địa chỉ cư trú', 'Trạng thái'];
      const headerRow = worksheet.addRow(headers);
      headerRow.height = 26;
      
      headerRow.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF16A34A' } // Green for Farmers
        };
        cell.font = {
          bold: true,
          color: { argb: 'FFFFFFFF' },
          name: 'Segoe UI',
          size: 11
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: 'center'
        };
      });

      filteredMembers.forEach((m, idx) => {
        const dob = m.dob ? m.dob.split('-').reverse().join('/') : '—';
        const age = getAge(m.dob);
        const statusText = m.status === 'resident' ? 'Thường trú' : m.status === 'temporary_resident' ? 'Tạm trú' : m.status === 'temporary_absent' ? 'Tạm vắng' : m.status;

        const addedRow = worksheet.addRow([
          idx + 1,
          m.full_name,
          dob,
          age,
          m.phone || '',
          m.occupation || '',
          m.permanent_address || '',
          statusText
        ]);
        
        addedRow.height = 24;
        addedRow.eachCell((cell, colNumber) => {
          cell.font = { name: 'Segoe UI', size: 11 };
          cell.alignment = {
            vertical: 'middle',
            horizontal: colNumber === 1 || colNumber === 3 || colNumber === 4 || colNumber === 5 || colNumber === 8 ? 'center' : 'left'
          };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
          };
        });
      });

      worksheet.columns.forEach((column, colIdx) => {
        if (colIdx === 0) {
          column.width = 6;
        } else {
          let maxLen = 0;
          column.values?.forEach(v => {
            const valStr = v ? v.toString() : '';
            if (valStr.length > maxLen) {
              maxLen = valStr.length;
            }
          });
          column.width = Math.min(Math.max(maxLen + 4, 12), 40);
        }
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `danh_sach_hoi_vien_nong_dan_${new Date().toISOString().slice(0,10)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      console.error('Export Excel error', e);
    }
  };

  // Helper: kiểm tra hộ có dữ liệu nông - ngư nghiệp hay không
  const hasAnyAgriData = (a?: HouseholdAgriData): boolean => {
    if (!a) return false;
    return Boolean(
      (a.rice_area_sao && a.rice_area_sao > 0) ||
      (a.crop_area_sao && a.crop_area_sao > 0) ||
      (a.crop_types && a.crop_types.trim()) ||
      (a.cattle_count && a.cattle_count > 0) ||
      (a.pig_count && a.pig_count > 0) ||
      (a.poultry_count && a.poultry_count > 0) ||
      (a.aquaculture_area_sao && a.aquaculture_area_sao > 0) ||
      (a.aquaculture_species && a.aquaculture_species.trim()) ||
      (a.boat_count && a.boat_count > 0) ||
      (a.fishing_job && a.fishing_job.trim()) ||
      (a.note && a.note.trim())
    );
  };

  const activeHouseholds = useMemo(
    () => households.filter(h => h.status !== 'moved_out'),
    [households]
  );

  const headNameByHhId = useMemo(() => {
    const resById = new Map<string, Resident>();
    const headByHh = new Map<string, Resident>();
    allResidents.forEach(r => {
      resById.set(r.id, r);
      if (r.is_head) headByHh.set(r.household_id, r);
    });
    const map = new Map<string, { name: string; phone: string }>();
    activeHouseholds.forEach(h => {
      const head = (h.head_of_household_id ? resById.get(h.head_of_household_id) : undefined) || headByHh.get(h.id);
      map.set(h.id, {
        name: head ? head.full_name : 'Chưa rõ chủ hộ',
        phone: head?.phone || ''
      });
    });
    return map;
  }, [activeHouseholds, allResidents]);

  // Tổng hợp số liệu Nông - Ngư nghiệp toàn tổ (theo bộ lọc Tổ tự quản hiện tại)
  const agriSummary = useMemo(() => {
    let householdsWithData = 0;
    let totalRiceSao = 0;
    let totalCropSao = 0;
    let totalCattle = 0;
    let totalPig = 0;
    let totalPoultry = 0;
    let totalAquaSao = 0;
    let totalBoats = 0;
    let fishingHouseholds = 0;

    activeHouseholds.forEach(h => {
      if (groupFilter !== 'all' && (h.self_management_group || '').trim().toLowerCase() !== groupFilter.trim().toLowerCase()) {
        return;
      }
      const a = h.agri_data;
      if (!hasAnyAgriData(a)) return;
      householdsWithData++;
      totalRiceSao += a?.rice_area_sao || 0;
      totalCropSao += a?.crop_area_sao || 0;
      totalCattle += a?.cattle_count || 0;
      totalPig += a?.pig_count || 0;
      totalPoultry += a?.poultry_count || 0;
      totalAquaSao += a?.aquaculture_area_sao || 0;
      totalBoats += a?.boat_count || 0;
      if ((a?.aquaculture_area_sao && a.aquaculture_area_sao > 0) || (a?.boat_count && a.boat_count > 0) || (a?.fishing_job && a.fishing_job.trim()) || (a?.aquaculture_species && a.aquaculture_species.trim())) {
        fishingHouseholds++;
      }
    });

    return {
      householdsWithData,
      totalRiceSao: Math.round(totalRiceSao * 100) / 100,
      totalCropSao: Math.round(totalCropSao * 100) / 100,
      totalLandHa: Math.round(((totalRiceSao + totalCropSao) / 20) * 100) / 100, // 1 ha = 20 sào (500m²/sào)
      totalCattle,
      totalPig,
      totalPoultry,
      totalAquaSao: Math.round(totalAquaSao * 100) / 100,
      totalBoats,
      fishingHouseholds,
    };
  }, [activeHouseholds, groupFilter]);

  const filteredAgriHouseholds = useMemo(() => {
    const q = agriSearch.trim().toLowerCase();
    return activeHouseholds.filter(h => {
      if (groupFilter !== 'all' && (h.self_management_group || '').trim().toLowerCase() !== groupFilter.trim().toLowerCase()) {
        return false;
      }
      const a = h.agri_data;
      const recorded = hasAnyAgriData(a);

      if (agriSectorFilter === 'all_recorded' && !recorded) return false;
      if (agriSectorFilter === 'unrecorded' && recorded) return false;
      if (agriSectorFilter === 'cropping' && !((a?.rice_area_sao || 0) > 0 || (a?.crop_area_sao || 0) > 0 || (a?.crop_types || '').trim())) return false;
      if (agriSectorFilter === 'livestock' && !((a?.cattle_count || 0) > 0 || (a?.pig_count || 0) > 0 || (a?.poultry_count || 0) > 0)) return false;
      if (agriSectorFilter === 'fisheries' && !((a?.aquaculture_area_sao || 0) > 0 || (a?.boat_count || 0) > 0 || (a?.fishing_job || '').trim() || (a?.aquaculture_species || '').trim())) return false;

      if (!q) return true;
      const headInfo = headNameByHhId.get(h.id);
      return (
        (headInfo?.name || '').toLowerCase().includes(q) ||
        (headInfo?.phone || '').includes(q) ||
        (h.address || '').toLowerCase().includes(q) ||
        (h.household_number || '').toLowerCase().includes(q) ||
        (a?.crop_types || '').toLowerCase().includes(q) ||
        (a?.aquaculture_species || '').toLowerCase().includes(q) ||
        (a?.fishing_job || '').toLowerCase().includes(q) ||
        (a?.note || '').toLowerCase().includes(q)
      );
    });
  }, [activeHouseholds, groupFilter, agriSectorFilter, agriSearch, headNameByHhId]);

  const handleOpenAgriEdit = (h: Household) => {
    setEditingAgriHousehold(h);
    setAgriForm(h.agri_data ? { ...h.agri_data } : {});
  };

  const handleSaveAgriData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgriHousehold) return;
    try {
      setIsSavingAgri(true);
      const cleaned: HouseholdAgriData = {
        rice_area_sao: agriForm.rice_area_sao && agriForm.rice_area_sao > 0 ? Number(agriForm.rice_area_sao) : undefined,
        crop_area_sao: agriForm.crop_area_sao && agriForm.crop_area_sao > 0 ? Number(agriForm.crop_area_sao) : undefined,
        crop_types: agriForm.crop_types?.trim() || undefined,
        cattle_count: agriForm.cattle_count && agriForm.cattle_count > 0 ? Math.floor(Number(agriForm.cattle_count)) : undefined,
        pig_count: agriForm.pig_count && agriForm.pig_count > 0 ? Math.floor(Number(agriForm.pig_count)) : undefined,
        poultry_count: agriForm.poultry_count && agriForm.poultry_count > 0 ? Math.floor(Number(agriForm.poultry_count)) : undefined,
        livestock_vaccinated: Boolean(agriForm.livestock_vaccinated),
        aquaculture_area_sao: agriForm.aquaculture_area_sao && agriForm.aquaculture_area_sao > 0 ? Number(agriForm.aquaculture_area_sao) : undefined,
        aquaculture_species: agriForm.aquaculture_species?.trim() || undefined,
        boat_count: agriForm.boat_count && agriForm.boat_count > 0 ? Math.floor(Number(agriForm.boat_count)) : undefined,
        fishing_job: agriForm.fishing_job?.trim() || undefined,
        note: agriForm.note?.trim() || undefined,
        updated_at: new Date().toISOString(),
      };
      const updatedHh: Household = {
        ...editingAgriHousehold,
        agri_data: hasAnyAgriData(cleaned) ? cleaned : undefined,
      };
      await db.saveHousehold(updatedHh);
      setHouseholds(prev => prev.map(h => h.id === updatedHh.id ? updatedHh : h));
      setEditingAgriHousehold(null);
      showToast('Đã cập nhật số liệu Nông – Ngư nghiệp thành công!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi lưu số liệu nông nghiệp.', 'danger');
    } finally {
      setIsSavingAgri(false);
    }
  };

  const handleExportAgriExcel = async () => {
    try {
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet('NongNguNghiep');
      const headers = [
        'STT', 'Chủ hộ', 'Số sổ / Địa chỉ', 'Tổ',
        'Lúa (sào)', 'Hoa màu (sào)', 'Cây trồng chính',
        'Trâu/Bò', 'Lợn', 'Gia cầm', 'Tiêm phòng',
        'Nuôi thủy sản (sào)', 'Đối tượng nuôi', 'Tàu/Thuyền', 'Nghề biển', 'Ghi chú'
      ];
      const headerRow = ws.addRow(headers);
      headerRow.height = 28;
      headerRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Segoe UI', size: 10.5 };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      });

      filteredAgriHouseholds.forEach((h, idx) => {
        const a = h.agri_data || {};
        const head = headNameByHhId.get(h.id);
        const row = ws.addRow([
          idx + 1,
          head?.name || 'Chưa rõ',
          `${h.household_number} - ${h.address}`,
          h.self_management_group || '',
          a.rice_area_sao || 0,
          a.crop_area_sao || 0,
          a.crop_types || '',
          a.cattle_count || 0,
          a.pig_count || 0,
          a.poultry_count || 0,
          a.livestock_vaccinated ? 'Đã tiêm' : '',
          a.aquaculture_area_sao || 0,
          a.aquaculture_species || '',
          a.boat_count || 0,
          a.fishing_job || '',
          a.note || ''
        ]);
        row.height = 22;
        row.eachCell((cell, colNum) => {
          cell.font = { name: 'Segoe UI', size: 10 };
          cell.alignment = { vertical: 'middle', horizontal: [1, 5, 6, 8, 9, 10, 11, 12, 14].includes(colNum) ? 'center' : 'left' };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
          };
        });
      });

      // Dòng tổng cộng
      const totalRow = ws.addRow([
        '', 'TỔNG CỘNG', `${filteredAgriHouseholds.length} hộ`, '',
        agriSummary.totalRiceSao, agriSummary.totalCropSao, '',
        agriSummary.totalCattle, agriSummary.totalPig, agriSummary.totalPoultry, '',
        agriSummary.totalAquaSao, '', agriSummary.totalBoats, '', ''
      ]);
      totalRow.height = 26;
      totalRow.eachCell(cell => {
        cell.font = { bold: true, name: 'Segoe UI', size: 10.5, color: { argb: 'FF14532D' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
      });

      ws.columns.forEach((col, i) => { col.width = i === 0 ? 6 : i === 2 ? 28 : 14; });
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `So_Lieu_Nong_Ngu_Nghiep_TDP_${currentYear}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Đã xuất file Excel báo cáo Nông – Ngư nghiệp!', 'success');
    } catch (e) {
      console.error('Export agri Excel error', e);
      showToast('Lỗi khi xuất file Excel.', 'danger');
    }
  };

  return (
    <div style={{ padding: '20px', fontFamily: "'Inter', sans-serif" }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'linear-gradient(135deg, #16a34a, #4ade80)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Sprout size={26} color="white" />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: '#14532d' }}>Hội Nông dân & Sản xuất Nông – Ngư nghiệp</h1>
            <p style={{ margin: 0, fontSize: '13px', color: '#6b7280' }}>Quản lý hội viên và số liệu trồng trọt, chăn nuôi, thủy sản / nghề biển TDP Quảng Giao</p>
          </div>
        </div>

        {/* Tab switcher */}
        <div style={{ display: 'flex', gap: '8px', background: '#f0fdf4', padding: '5px', borderRadius: '10px', border: '1px solid #bbf7d0' }}>
          <button
            type="button"
            onClick={() => setActiveTab('members')}
            style={{
              padding: '7px 14px',
              borderRadius: '7px',
              border: 'none',
              background: activeTab === 'members' ? '#16a34a' : 'transparent',
              color: activeTab === 'members' ? 'white' : '#166534',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            👥 Hội viên ({members.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('agri')}
            style={{
              padding: '7px 14px',
              borderRadius: '7px',
              border: 'none',
              background: activeTab === 'agri' ? '#16a34a' : 'transparent',
              color: activeTab === 'agri' ? 'white' : '#166534',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            🌾 Số liệu Nông – Ngư nghiệp ({agriSummary.householdsWithData} hộ)
          </button>
        </div>
      </div>

      {activeTab === 'members' ? (
      <>

      {/* Stats Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '24px' }}>
        <div style={{ background: 'white', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '16px', borderLeft: '4px solid #16a34a' }}>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#16a34a' }}>{members.length}</div>
          <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '4px' }}>Tổng hội viên</div>
          <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>Đã đăng ký Chi hội Nông dân</div>
        </div>
        <div style={{ background: 'white', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '16px', borderLeft: '4px solid #22c55e' }}>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#22c55e' }}>{members.filter(r => r.status === 'resident').length}</div>
          <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '4px' }}>Hội viên thường trú</div>
          <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>Đang hoạt động thường xuyên</div>
        </div>
        <div style={{ background: 'white', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '16px', borderLeft: '4px solid #86efac' }}>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#15803d' }}>3</div>
          <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '4px' }}>Ban chấp hành chi hội</div>
          <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>Chi hội trưởng, chi hội phó, ủy viên</div>
        </div>
      </div>

      {/* Filter + Search */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Users size={16} style={{ color: '#16a34a' }} />
            <span style={{ fontSize: '15px', fontWeight: 700, color: '#14532d' }}>
              Danh sách hội viên Nông dân ({filteredMembers.length})
            </span>
          </div>

          {/* Search to Add Dropdown */}
          {!isGuest && (
            <div style={{ position: 'relative', width: '280px', display: 'inline-block' }}>
              <div className="search-box" style={{ width: '100%', border: '1px solid #bbf7d0', background: 'white' }}>
                <UserPlus size={14} style={{ color: '#16a34a' }} />
                <input
                  type="text"
                  placeholder="Nhập tên nhân khẩu để thêm..."
                  value={residentSearchQuery}
                  onChange={e => setResidentSearchQuery(e.target.value)}
                  style={{ fontSize: '12.5px' }}
                />
              </div>

              {residentSearchResults.length > 0 && (
                <div style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  right: 0,
                  background: 'white',
                  border: '1px solid #bbf7d0',
                  borderRadius: '8px',
                  boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
                  zIndex: 50,
                  marginTop: '4px',
                  maxHeight: '240px',
                  overflowY: 'auto',
                  textAlign: 'left'
                }}>
                  {residentSearchResults.map(r => {
                    const age = getAge(r.dob);
                    return (
                      <div 
                        key={r.id} 
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          borderBottom: '1px solid #f0fdf4',
                          fontSize: '12.5px'
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, color: '#111827' }}>{r.full_name}</div>
                          <div style={{ fontSize: '11px', color: '#6b7280' }}>
                            {age} tuổi | {r.gender === 'female' ? 'Nữ' : 'Nam'}
                          </div>
                        </div>
                        <button
                          onClick={() => handleAddMember(r)}
                          style={{
                            padding: '3px 8px',
                            background: '#16a34a',
                            color: 'white',
                            border: 'none',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: '600',
                            cursor: 'pointer'
                          }}
                        >
                          Thêm
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {canPrintExport && (
            <>
              <button 
                onClick={handleExportExcel} 
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', borderRadius: '8px', fontSize: '12.5px', fontWeight: '600', cursor: 'pointer', background: '#ecfeff', border: '1px solid #c5f2f7', color: '#0891b2', transition: 'all 0.15s ease' }}
                onMouseOver={(e) => { e.currentTarget.style.background = '#cffafe'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
                onMouseOut={(e) => { e.currentTarget.style.background = '#ecfeff'; e.currentTarget.style.transform = 'none'; }}
              >
                <FileDown size={16} />
                Xuất Excel/CSV
              </button>

              <button 
                onClick={handlePrint} 
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', borderRadius: '8px', fontSize: '12.5px', fontWeight: '600', cursor: 'pointer', background: '#f5f3ff', border: '1px solid #ddd6fe', color: '#5b21b6', transition: 'all 0.15s ease' }}
                onMouseOver={(e) => { e.currentTarget.style.background = '#ede9fe'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
                onMouseOut={(e) => { e.currentTarget.style.background = '#f5f3ff'; e.currentTarget.style.transform = 'none'; }}
              >
                <Printer size={16} />
                In danh sách
              </button>
            </>
          )}

          <select
            value={groupFilter}
            onChange={e => setGroupFilter(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', outline: 'none', fontSize: '13px', color: '#14532d', cursor: 'pointer' }}
          >
            <option value="all">Tất cả các tổ</option>
            {groupsList.map((g: string) => <option key={g} value={g}>{g}</option>)}
          </select>
          <div className="search-box" style={{ width: '200px' }}>
            <Search size={14} />
            <input
              type="text"
              placeholder="Tìm kiếm hội viên..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div style={{ background: 'white', borderRadius: '12px', border: '1px solid #e5e7eb', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f0fdf4' }}>
              {['STT', 'Họ và tên', 'Ngày sinh', 'Tuổi', 'Điện thoại', 'Nghề nghiệp', 'Địa chỉ', 'Trạng thái', ...(!isGuest ? ['Hành động'] : [])].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredMembers.length === 0 ? (
              <tr>
                <td colSpan={!isGuest ? 9 : 8} style={{ textAlign: 'center', padding: '48px 16px', color: '#9ca3af', fontSize: '14px' }}>
                  <Sprout size={32} style={{ display: 'block', margin: '0 auto 8px', opacity: 0.3 }} />
                  {searchQuery || groupFilter !== 'all'
                    ? 'Không tìm thấy hội viên nào khớp kết quả tìm kiếm.'
                    : 'Chưa có hội viên nào. Nhập tên nhân khẩu ở ô tìm kiếm bên trên để thêm nhanh.'}
                </td>
              </tr>
            ) : filteredMembers.map((m, idx) => {
              const dobFormatted = m.dob ? m.dob.split('-').reverse().join('/') : '—';
              const statusLabel = m.status === 'resident' ? 'Thường trú' : m.status === 'temporary_resident' ? 'Tạm trú' : m.status === 'temporary_absent' ? 'Tạm vắng' : m.status;
              const statusColor = m.status === 'resident' ? '#15803d' : m.status === 'temporary_absent' ? '#d97706' : '#6b7280';
              return (
                <tr key={m.id} style={{ borderTop: '1px solid #f3f4f6', transition: 'background 0.15s' }}
                  onMouseEnter={e => (e.currentTarget.style.background = '#f0fdf4')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                  <td style={{ padding: '12px 16px', fontSize: '13px', color: '#6b7280' }}>{idx + 1}</td>
                  <td style={{ padding: '12px 16px', fontSize: '13px', fontWeight: 600, color: '#111827' }}>{m.full_name}</td>
                  <td style={{ padding: '12px 16px', fontSize: '13px', color: '#374151' }}>{dobFormatted}</td>
                  <td style={{ padding: '12px 16px', fontSize: '13px', color: '#374151', textAlign: 'center' }}>{getAge(m.dob)}</td>
                  <td style={{ padding: '12px 16px', fontSize: '13px', color: '#374151' }}>
                    {m.phone ? <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Phone size={12} />{m.phone}</span> : '—'}
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: '13px', color: '#374151' }}>{m.occupation || '—'}</td>
                  <td style={{ padding: '12px 16px', fontSize: '12px', color: '#6b7280', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.permanent_address || '—'}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: statusColor, background: statusColor + '18', padding: '3px 10px', borderRadius: '20px' }}>
                      {statusLabel}
                    </span>
                  </td>
                  {!isGuest && (
                    <td style={{ padding: '8px 16px' }}>
                      <button
                        onClick={() => handleRemoveMember(m)}
                        style={{
                          padding: '4px 8px',
                          background: '#fef2f2',
                          border: '1px solid #fee2e2',
                          color: '#dc2626',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: '600',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                        onMouseOver={e => (e.currentTarget.style.background = '#fee2e2')}
                        onMouseOut={e => (e.currentTarget.style.background = '#fef2f2')}
                      >
                        ❌ Rút
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Info panel */}
      <div style={{ marginTop: '20px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '16px' }}>
        <h3 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 700, color: '#14532d' }}>💡 Hướng dẫn</h3>
        <p style={{ margin: 0, fontSize: '13px', color: '#15803d', lineHeight: 1.6 }}>
          Nhập tên nhân khẩu ở ô tìm kiếm nhanh bên trên để thêm nhanh hội viên vào Chi hội Nông dân địa bàn.
        </p>
      </div>
      </>
      ) : (
      /* TAB 2: SỐ LIỆU NÔNG - NGƯ NGHIỆP */
      <>
        {/* 4 Summary Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px', marginBottom: '20px' }}>
          <div style={{ background: 'white', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '14px 16px', borderLeft: '4px solid #16a34a' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#15803d' }}>🌾 TRỒNG TRỌT (LÚA / HOA MÀU)</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#14532d', marginTop: '4px' }}>
              {agriSummary.totalRiceSao + agriSummary.totalCropSao} sào <span style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>({agriSummary.totalLandHa} ha)</span>
            </div>
            <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
              Lúa: <strong>{agriSummary.totalRiceSao}</strong> sào • Hoa màu: <strong>{agriSummary.totalCropSao}</strong> sào
            </div>
          </div>

          <div style={{ background: 'white', border: '1px solid #fed7aa', borderRadius: '12px', padding: '14px 16px', borderLeft: '4px solid #ea580c' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#c2410c' }}>🐄 CHĂN NUÔI GIA SÚC – GIA CẦM</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#9a3412', marginTop: '4px' }}>
              {agriSummary.totalCattle + agriSummary.totalPig + agriSummary.totalPoultry} con
            </div>
            <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
              Trâu/Bò: <strong>{agriSummary.totalCattle}</strong> • Lợn: <strong>{agriSummary.totalPig}</strong> • Gia cầm: <strong>{agriSummary.totalPoultry}</strong>
            </div>
          </div>

          <div style={{ background: 'white', border: '1px solid #bae6fd', borderRadius: '12px', padding: '14px 16px', borderLeft: '4px solid #0284c7' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#0369a1', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Fish size={14} /> THỦY SẢN & NGHỀ BIỂN
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#0c4a6e', marginTop: '4px' }}>
              {agriSummary.totalAquaSao} sào • {agriSummary.totalBoats} tàu/thuyền
            </div>
            <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
              Tổng số hộ thủy sản / nghề biển: <strong>{agriSummary.fishingHouseholds}</strong> hộ
            </div>
          </div>

          <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px 16px', borderLeft: '4px solid #475569' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>📋 HỘ ĐÃ KÊ KHAI SẢN XUẤT</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#1e293b', marginTop: '4px' }}>
              {agriSummary.householdsWithData} / {activeHouseholds.length} hộ
            </div>
            <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
              Chọn lọc "Chưa kê khai" để nhập nhanh cho hộ mới
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }} />
              <input
                type="text"
                placeholder="Tìm chủ hộ, địa chỉ, cây trồng, nghề biển..."
                value={agriSearch}
                onChange={e => setAgriSearch(e.target.value)}
                style={{ padding: '7px 12px 7px 32px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', width: '260px', background: 'white' }}
              />
            </div>

            <select
              value={agriSectorFilter}
              onChange={e => setAgriSectorFilter(e.target.value as any)}
              style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontSize: '13px', fontWeight: 600, color: '#14532d', background: 'white' }}
            >
              <option value="all_recorded">Hộ đã kê khai ({agriSummary.householdsWithData})</option>
              <option value="all_households">Tất cả hộ trong Tổ ({activeHouseholds.length})</option>
              <option value="cropping">🌾 Có trồng trọt (Lúa / Hoa màu)</option>
              <option value="livestock">🐄 Có chăn nuôi</option>
              <option value="fisheries">🐟 Có thủy sản / Nghề biển</option>
              <option value="unrecorded">Chưa kê khai số liệu</option>
            </select>

            <select
              value={groupFilter}
              onChange={e => setGroupFilter(e.target.value)}
              style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', background: 'white' }}
            >
              <option value="all">Tất cả Tổ tự quản</option>
              {groupsList.map((g: string) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>

          {canPrintExport && (
            <button
              type="button"
              onClick={handleExportAgriExcel}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '7px 14px', borderRadius: '8px', border: '1px solid #16a34a',
                background: '#16a34a', color: 'white', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer'
              }}
            >
              <FileDown size={14} /> Xuất Excel Nông – Ngư nghiệp
            </button>
          )}
        </div>

        {/* Table */}
        <div style={{ background: 'white', borderRadius: '12px', border: '1px solid #e5e7eb', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#f0fdf4', color: '#14532d', textAlign: 'left' }}>
                <th style={{ padding: '11px 12px', fontWeight: 700 }}>STT</th>
                <th style={{ padding: '11px 12px', fontWeight: 700 }}>Chủ hộ & Địa chỉ</th>
                <th style={{ padding: '11px 12px', fontWeight: 700 }}>🌾 Trồng trọt</th>
                <th style={{ padding: '11px 12px', fontWeight: 700 }}>🐄 Chăn nuôi</th>
                <th style={{ padding: '11px 12px', fontWeight: 700 }}>🐟 Thủy sản / Nghề biển</th>
                <th style={{ padding: '11px 12px', fontWeight: 700 }}>Ghi chú</th>
                {!isGuest && <th style={{ padding: '11px 12px', fontWeight: 700, textAlign: 'center' }}>Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {filteredAgriHouseholds.length === 0 ? (
                <tr>
                  <td colSpan={isGuest ? 6 : 7} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>
                    {agriSectorFilter === 'all_recorded'
                      ? 'Chưa có hộ nào được kê khai số liệu Nông – Ngư nghiệp. Hãy chọn "Tất cả hộ trong Tổ" ở bộ lọc trên để bắt đầu nhập số liệu.'
                      : 'Không tìm thấy hộ gia đình phù hợp.'}
                  </td>
                </tr>
              ) : filteredAgriHouseholds.slice(0, 150).map((h, idx) => {
                const a = h.agri_data;
                const head = headNameByHhId.get(h.id);
                return (
                  <tr key={h.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px 12px', color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{head?.name || 'Chưa rõ'}</div>
                      <div style={{ fontSize: '11.5px', color: '#64748b' }}>{h.household_number} • {h.address}</div>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      {(a?.rice_area_sao || a?.crop_area_sao || a?.crop_types) ? (
                        <div>
                          {a.rice_area_sao ? <div>Lúa: <strong>{a.rice_area_sao}</strong> sào</div> : null}
                          {a.crop_area_sao ? <div>Hoa màu: <strong>{a.crop_area_sao}</strong> sào</div> : null}
                          {a.crop_types ? <div style={{ fontSize: '11.5px', color: '#15803d' }}>{a.crop_types}</div> : null}
                        </div>
                      ) : <span style={{ color: '#94a3b8' }}>—</span>}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      {(a?.cattle_count || a?.pig_count || a?.poultry_count) ? (
                        <div>
                          {a.cattle_count ? <span>Trâu/Bò: <strong>{a.cattle_count}</strong> </span> : null}
                          {a.pig_count ? <span>Lợn: <strong>{a.pig_count}</strong> </span> : null}
                          {a.poultry_count ? <span>Gia cầm: <strong>{a.poultry_count}</strong></span> : null}
                          {a.livestock_vaccinated && (
                            <div style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600 }}>✓ Đã tiêm phòng</div>
                          )}
                        </div>
                      ) : <span style={{ color: '#94a3b8' }}>—</span>}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      {(a?.aquaculture_area_sao || a?.boat_count || a?.fishing_job || a?.aquaculture_species) ? (
                        <div>
                          {a.aquaculture_area_sao ? <div>Ao/Đầm: <strong>{a.aquaculture_area_sao}</strong> sào {a.aquaculture_species ? `(${a.aquaculture_species})` : ''}</div> : (a.aquaculture_species ? <div>Nuôi: {a.aquaculture_species}</div> : null)}
                          {a.boat_count ? <div>Tàu/Thuyền: <strong>{a.boat_count}</strong> chiếc</div> : null}
                          {a.fishing_job ? <div style={{ fontSize: '11.5px', color: '#0369a1' }}>{a.fishing_job}</div> : null}
                        </div>
                      ) : <span style={{ color: '#94a3b8' }}>—</span>}
                    </td>
                    <td style={{ padding: '10px 12px', fontSize: '12px', color: '#475569', maxWidth: '180px' }}>
                      {a?.note || <span style={{ color: '#94a3b8' }}>—</span>}
                    </td>
                    {!isGuest && (
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenAgriEdit(h)}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: '4px',
                            padding: '5px 10px', borderRadius: '6px',
                            border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#15803d',
                            fontWeight: 600, fontSize: '12px', cursor: 'pointer'
                          }}
                        >
                          <Edit2 size={12} /> Cập nhật
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredAgriHouseholds.length > 150 && (
            <div style={{ padding: '10px 14px', fontSize: '12px', color: '#64748b', background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
              Đang hiển thị 150/{filteredAgriHouseholds.length} hộ. Hãy gõ tên chủ hộ hoặc chọn Tổ tự quản để lọc nhanh hơn.
            </div>
          )}
        </div>
      </>
      )}

      {/* Modal Cập nhật số liệu Nông - Ngư nghiệp */}
      {editingAgriHousehold && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px'
          }}
          onClick={() => setEditingAgriHousehold(null)}
        >
          <div
            style={{ background: 'white', borderRadius: '14px', width: '100%', maxWidth: '620px', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.15)' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#14532d' }}>
                  🌾 Cập nhật số liệu Nông – Ngư nghiệp
                </h3>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                  Hộ: <strong>{headNameByHhId.get(editingAgriHousehold.id)?.name || 'Chưa rõ'}</strong> • {editingAgriHousehold.address}
                </div>
              </div>
              <button type="button" onClick={() => setEditingAgriHousehold(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveAgriData} style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* 1. Trồng trọt */}
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '12px' }}>
                <div style={{ fontWeight: 700, fontSize: '13px', color: '#15803d', marginBottom: '8px' }}>1. Trồng trọt (Lúa & Hoa màu)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Diện tích lúa (sào)</label>
                    <input
                      type="number" step="0.1" min="0"
                      value={agriForm.rice_area_sao ?? ''}
                      onChange={e => setAgriForm({ ...agriForm, rice_area_sao: e.target.value === '' ? undefined : parseFloat(e.target.value) })}
                      placeholder="VD: 3.5"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Diện tích hoa màu / rau (sào)</label>
                    <input
                      type="number" step="0.1" min="0"
                      value={agriForm.crop_area_sao ?? ''}
                      onChange={e => setAgriForm({ ...agriForm, crop_area_sao: e.target.value === '' ? undefined : parseFloat(e.target.value) })}
                      placeholder="VD: 1.5"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Loại cây trồng chính</label>
                  <input
                    type="text"
                    value={agriForm.crop_types || ''}
                    onChange={e => setAgriForm({ ...agriForm, crop_types: e.target.value })}
                    placeholder="VD: Lúa 2 vụ, lạc, khoai lang, rau màu..."
                    style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>
              </div>

              {/* 2. Chăn nuôi */}
              <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '12px' }}>
                <div style={{ fontWeight: 700, fontSize: '13px', color: '#c2410c', marginBottom: '8px' }}>2. Chăn nuôi (Gia súc – Gia cầm)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Trâu / Bò (con)</label>
                    <input
                      type="number" min="0"
                      value={agriForm.cattle_count ?? ''}
                      onChange={e => setAgriForm({ ...agriForm, cattle_count: e.target.value === '' ? undefined : parseInt(e.target.value, 10) })}
                      placeholder="0"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Lợn (con)</label>
                    <input
                      type="number" min="0"
                      value={agriForm.pig_count ?? ''}
                      onChange={e => setAgriForm({ ...agriForm, pig_count: e.target.value === '' ? undefined : parseInt(e.target.value, 10) })}
                      placeholder="0"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Gia cầm (con)</label>
                    <input
                      type="number" min="0"
                      value={agriForm.poultry_count ?? ''}
                      onChange={e => setAgriForm({ ...agriForm, poultry_count: e.target.value === '' ? undefined : parseInt(e.target.value, 10) })}
                      placeholder="0"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 600, color: '#9a3412', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(agriForm.livestock_vaccinated)}
                    onChange={e => setAgriForm({ ...agriForm, livestock_vaccinated: e.target.checked })}
                  />
                  Đã tiêm phòng dịch bệnh định kỳ
                </label>
              </div>

              {/* 3. Thủy sản / Nghề biển */}
              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '10px', padding: '12px' }}>
                <div style={{ fontWeight: 700, fontSize: '13px', color: '#0369a1', marginBottom: '8px' }}>3. Thủy sản & Nghề biển</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Diện tích ao / đầm nuôi (sào)</label>
                    <input
                      type="number" step="0.1" min="0"
                      value={agriForm.aquaculture_area_sao ?? ''}
                      onChange={e => setAgriForm({ ...agriForm, aquaculture_area_sao: e.target.value === '' ? undefined : parseFloat(e.target.value) })}
                      placeholder="VD: 2"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Đối tượng nuôi trồng</label>
                    <input
                      type="text"
                      value={agriForm.aquaculture_species || ''}
                      onChange={e => setAgriForm({ ...agriForm, aquaculture_species: e.target.value })}
                      placeholder="VD: Tôm, cá, ngao..."
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Số tàu / thuyền / bè mảng</label>
                    <input
                      type="number" min="0"
                      value={agriForm.boat_count ?? ''}
                      onChange={e => setAgriForm({ ...agriForm, boat_count: e.target.value === '' ? undefined : parseInt(e.target.value, 10) })}
                      placeholder="0"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Nghề biển chính</label>
                    <input
                      type="text"
                      value={agriForm.fishing_job || ''}
                      onChange={e => setAgriForm({ ...agriForm, fishing_job: e.target.value })}
                      placeholder="VD: Đánh bắt gần bờ, lưới rê, chế biến hải sản..."
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                </div>
              </div>

              {/* 4. Ghi chú */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Ghi chú (máy móc nông nghiệp, thiệt hại thiên tai, hỗ trợ...)</label>
                <input
                  type="text"
                  value={agriForm.note || ''}
                  onChange={e => setAgriForm({ ...agriForm, note: e.target.value })}
                  placeholder="Tùy chọn..."
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => setEditingAgriHousehold(null)}
                  style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: 'white', fontWeight: 600, cursor: 'pointer' }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingAgri}
                  style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', background: '#16a34a', color: 'white', fontWeight: 700, cursor: 'pointer' }}
                >
                  {isSavingAgri ? 'Đang lưu...' : 'Lưu số liệu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default FarmersAssociation;
