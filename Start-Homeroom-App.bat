@echo off
chcp 65001 >nul
pushd "%~dp0"
echo Starting Krou.Smart on http://localhost:5173 ...
start "" "http://localhost:5173"
npm run dev
popd
