from flask import Flask, request, jsonify, render_template
import yfinance as yf
import pandas as pd
from datetime import datetime
import os

app = Flask(__name__)

def calculate_max_pain(ticker_symbol, selected_expiry=None):
    print(f"[{ticker_symbol}] 실시간 옵션 데이터를 불러오는 중... (만기일: {selected_expiry if selected_expiry else '최근접'})")
    ticker = yf.Ticker(ticker_symbol)

    # 1. 가격 데이터 먼저 가져오기 (ATM 계산 및 차트 범위 산정을 위해)
    try:
        history = ticker.history(period='1d')
        if history.empty:
            return {"error": f"{ticker_symbol}의 가격 데이터를 불러올 수 없습니다."}
        current_price = history['Close'].iloc[-1]
    except Exception as e:
        return {"error": f"가격 데이터를 가져오는 중 오류가 발생했습니다: {str(e)}"}

    # 2. 만기일 목록 가져오기
    try:
        expirations = ticker.options
    except Exception as e:
        return {"error": f"만기일 데이터를 가져오는 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요. (상세: {str(e)})"}
        
    if not expirations:
        return {"error": f"{ticker_symbol}의 옵션 데이터가 없습니다."}
    
    # 3. 만기일 결정
    target_expiry = selected_expiry if selected_expiry in expirations else expirations[0]
    
    # 4. 해당 만기일의 옵션 체인 (콜, 풋) 데이터 가져오기
    try:
        opt = ticker.option_chain(target_expiry)
    except Exception as e:
        return {"error": f"옵션 데이터를 가져오는 중 오류가 발생했습니다: {str(e)}"}
        
    calls = opt.calls
    puts = opt.puts

    if calls.empty and puts.empty:
        return {"error": f"{ticker_symbol}의 해당 만기일({target_expiry})에 대한 유효한 콜/풋 데이터가 없습니다."}

    # 5. 기존 Max Pain 계산
    strikes = sorted(set(calls['strike'].tolist() + puts['strike'].tolist()))
    max_pain_data = []

    for spot_price in strikes:
        call_loss = calls[calls['strike'] < spot_price].apply(
            lambda row: (spot_price - row['strike']) * (row['openInterest'] if pd.notna(row['openInterest']) else 0), axis=1
        ).sum()
        
        put_loss = puts[puts['strike'] > spot_price].apply(
            lambda row: (row['strike'] - spot_price) * (row['openInterest'] if pd.notna(row['openInterest']) else 0), axis=1
        ).sum()
        
        total_pain = call_loss + put_loss
        max_pain_data.append({'Strike': spot_price, 'Total Pain': total_pain})

    if not max_pain_data:
        return {"error": "맥스 페인 데이터를 계산할 수 없습니다."}

    df = pd.DataFrame(max_pain_data)
    max_pain_row = df.loc[df['Total Pain'].idxmin()]
    max_pain_price = max_pain_row['Strike']
    
    current_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    disparity_rate = ((max_pain_price - current_price) / current_price * 100)

    # 6. 신규 기능 (PCR - 풋/콜 미결제약정 비율)
    total_call_oi = calls['openInterest'].sum(skipna=True) if not calls.empty else 0
    total_put_oi = puts['openInterest'].sum(skipna=True) if not puts.empty else 0
    pcr_value = (total_put_oi / total_call_oi) if total_call_oi > 0 else 0

    # 7. 신규 기능 (ATM IV - 내재 변동성 계산)
    # 현재가 위아래 5% 범위에 있는 옵션들의 IV 평균을 구함
    lower_bound_iv = current_price * 0.95
    upper_bound_iv = current_price * 1.05
    
    atm_calls = calls[(calls['strike'] >= lower_bound_iv) & (calls['strike'] <= upper_bound_iv)]
    atm_puts = puts[(puts['strike'] >= lower_bound_iv) & (puts['strike'] <= upper_bound_iv)]
    
    iv_list = []
    if not atm_calls.empty:
        iv_list.extend(atm_calls['impliedVolatility'].dropna().tolist())
    if not atm_puts.empty:
        iv_list.extend(atm_puts['impliedVolatility'].dropna().tolist())
        
    atm_iv = (sum(iv_list) / len(iv_list)) if iv_list else 0

    # 8. 신규 기능 (차트용 데이터: +- 20% 구간 스트라이크만 추출)
    lower_bound_chart = current_price * 0.8
    upper_bound_chart = current_price * 1.2
    
    chart_strikes = [s for s in strikes if lower_bound_chart <= s <= upper_bound_chart]
    chart_calls_oi = []
    chart_puts_oi = []
    
    for s in chart_strikes:
        c_oi = calls.loc[calls['strike'] == s, 'openInterest'].sum()
        p_oi = puts.loc[puts['strike'] == s, 'openInterest'].sum()
        chart_calls_oi.append(int(c_oi) if pd.notna(c_oi) else 0)
        chart_puts_oi.append(int(p_oi) if pd.notna(p_oi) else 0)

    # 9. 응답 데이터 구성 반환
    return {
        "ticker": ticker_symbol.upper(),
        "current_time": current_time,
        "current_price": round(current_price, 2),
        "expiry_date": target_expiry,
        "available_expirations": list(expirations),
        "max_pain_price": round(max_pain_price, 2),
        "disparity_rate": round(disparity_rate, 2),
        "pcr_value": round(pcr_value, 2),
        "atm_iv": round(atm_iv * 100, 2), # %로 변환
        "chart_data": {
            "strikes": chart_strikes,
            "calls_oi": chart_calls_oi,
            "puts_oi": chart_puts_oi
        }
    }

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/maxpain')
def get_max_pain():
    ticker = request.args.get('ticker', '').strip().upper()
    expiry = request.args.get('expiry', '').strip()
    
    if not ticker:
        return jsonify({"error": "티커를 입력해주세요."}), 400
        
    result = calculate_max_pain(ticker, expiry if expiry else None)
    
    if "error" in result:
        return jsonify(result), 400
        
    return jsonify(result)

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5050))
    app.run(debug=True, host='0.0.0.0', port=port)
