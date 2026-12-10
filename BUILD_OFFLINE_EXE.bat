@echo off
chcp 65001 >nul
title BUILD FILE .EXE OFFLINE DOC LAP - TDP QUANG GIAO
echo ================================================================
echo    DONG GOI PHAN MEM CHAY OFFLINE 100%% (.EXE) - TDP QUANG GIAO
echo    - Khong can Internet, khong can dang nhap Supabase
echo    - Luu toan bo du lieu truc tiep tren may tinh
echo    - Khong anh huong den ban web Online dang chay
echo ================================================================
echo.

cd /d "%~dp0"

if not exist "node_modules" (
    echo [HE THONG] Dang cai dat thu vien (node_modules)...
    call npm install
    if %errorlevel% neq 0 (
        echo [LOI] Cai dat thu vien that bai!
        pause
        exit /b 1
    )
)

echo [BUOC 1/2] Dang bien dich ma nguon che do OFFLINE (VITE_OFFLINE_ONLY=true)...
set VITE_OFFLINE_ONLY=true
call npm run electron:pack
set VITE_OFFLINE_ONLY=

if %errorlevel% neq 0 (
    echo.
    echo [LOI] Co loi xay ra trong qua trinh dong goi .EXE!
    pause
    exit /b 1
)

echo.
echo [BUOC 2/2] Dang xuat file .EXE Offline ra thu muc goc...

set "OUT_EXE="
if exist "dist-electron\QuanLyDanCuTDPQuangGiao Setup 0.0.0.exe" set "OUT_EXE=dist-electron\QuanLyDanCuTDPQuangGiao Setup 0.0.0.exe"
if not defined OUT_EXE if exist "dist-electron\QuanLyDanCuTDPQuangGiao 0.0.0.exe" set "OUT_EXE=dist-electron\QuanLyDanCuTDPQuangGiao 0.0.0.exe"

if defined OUT_EXE (
    copy /y "%OUT_EXE%" "QuanLyDanCuTDPQuangGiao_OFFLINE.exe" >nul
    echo.
    echo ================================================================
    echo    BUILD THANH CONG 100%%!
    echo ================================================================
    echo File chay Offline da san sang tai:
    echo    %CD%\QuanLyDanCuTDPQuangGiao_OFFLINE.exe
    echo.
    echo Ban co the copy file nay sang bat ky may tinh Windows nao de cai va
    echo chay Offline hoan toan (luu du lieu truc tiep tren may do).
) else (
    echo [LUU Y] Da dong goi xong! Vui long mo thu muc "dist-electron" de lay file .exe.
)

echo.
pause
