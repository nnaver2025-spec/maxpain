#!/bin/bash

# 스크립트가 위치한 폴더로 이동 (Desktop/maxpain)
cd "$(dirname "$0")"

# 파이썬 가상환경 활성화
source venv/bin/activate

echo "============================================="
echo "   Max Pain 프로 대시보드 서버를 시작합니다.   "
echo "============================================="
echo "브라우저가 곧 자동으로 열립니다..."

# 1.5초 뒤에 백그라운드에서 사파리/크롬 등 기본 브라우저 열기
(sleep 1.5 && open "http://127.0.0.1:5050") &

# Flask 서버 실행
python app.py
