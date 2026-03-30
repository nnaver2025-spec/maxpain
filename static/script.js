// Global Chart Instance
let oiChart = null;

// DOM Elements
const form = document.getElementById('search-form');
const tickerInput = document.getElementById('ticker-input');
const expirySelect = document.getElementById('expiry-select');
const loadingDiv = document.getElementById('loading');
const resultCard = document.getElementById('result-card');
const errorMsg = document.getElementById('error-message');
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

// Helper to Update PCR UI
function updatePCR(pcr) {
    const valEl = document.getElementById('res-pcr-value');
    const badgeEl = document.getElementById('res-pcr-badge');
    const textEl = document.getElementById('res-pcr-text');
    
    valEl.textContent = pcr.toFixed(2);
    
    if (pcr >= 1.0) {
        badgeEl.textContent = '극도의 공포 (Bearish)';
        badgeEl.className = 'badge badge-negative';
        textEl.innerHTML = `시장에 하락(풋)에 베팅하는 물량이 더 많습니다.<br>하지만 역발상 투자자들에게는 바닥(매수 기회)의 신호이기도 합니다.`;
    } else if (pcr <= 0.7) {
        badgeEl.textContent = '극도의 낙관 (Bullish)';
        badgeEl.className = 'badge badge-positive';
        textEl.innerHTML = `시장에 상승(콜)에 베팅하는 물량이 압도적으로 많습니다.<br>낙관론이 팽배해 단기 고점일 위험이 있습니다.`;
    } else {
        badgeEl.textContent = '중립 (Neutral)';
        badgeEl.className = 'badge badge-neutral';
        textEl.innerHTML = `상승과 하락에 대한 베팅이 균형을 이루고 있습니다.<br>안정적인 시장 흐름이 예상됩니다.`;
    }
}

// Chart.js Rendering
function renderChart(chartData) {
    const ctx = document.getElementById('oiChart').getContext('2d');
    
    if (oiChart) {
        oiChart.destroy();
    }
    
    oiChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: chartData.strikes,
            datasets: [
                {
                    label: '콜(Call) OI - 저항선',
                    data: chartData.calls_oi,
                    backgroundColor: 'rgba(16, 185, 129, 0.6)', // Greenish
                    borderColor: 'rgba(16, 185, 129, 1)',
                    borderWidth: 1,
                    stack: 'Stack 0'
                },
                {
                    label: '풋(Put) OI - 지지선',
                    data: chartData.puts_oi,
                    backgroundColor: 'rgba(239, 68, 68, 0.6)', // Reddish
                    borderColor: 'rgba(239, 68, 68, 1)',
                    borderWidth: 1,
                    stack: 'Stack 1'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: {
                    labels: { color: '#94a3b8' }
                },
                tooltip: {
                    backgroundColor: 'rgba(15, 23, 42, 0.9)',
                    titleColor: '#fff',
                    bodyColor: '#cbd5e1',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    ticks: { color: '#94a3b8' },
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    title: { display: true, text: '행사가격(Strike)', color: '#64748b' }
                },
                y: {
                    ticks: { color: '#94a3b8' },
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    title: { display: true, text: '미결제약정(OI)', color: '#64748b' }
                }
            }
        }
    });
}

// Fetch Data
async function fetchData(ticker, expiry = '') {
    // UI Loading state
    loadingDiv.classList.remove('hidden');
    resultCard.classList.add('hidden');
    errorMsg.classList.add('hidden');

    try {
        const url = `/api/maxpain?ticker=${encodeURIComponent(ticker)}` + (expiry ? `&expiry=${encodeURIComponent(expiry)}` : '');
        const response = await fetch(url);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || '알 수 없는 오류가 발생했습니다.');
        }

        // 1. Header Population
        document.getElementById('res-ticker').textContent = data.ticker;
        document.getElementById('res-time').textContent = data.current_time;
        
        // Populate Expirations Dropdown (Only if expiry wasn't manually selected to preserve selection state)
        if (!expiry) {
            expirySelect.innerHTML = '';
            data.available_expirations.forEach(exp => {
                const opt = document.createElement('option');
                opt.value = exp;
                opt.textContent = exp;
                if (exp === data.expiry_date) opt.selected = true;
                expirySelect.appendChild(opt);
            });
        }

        // 2. Summary Tab
        document.getElementById('res-current-price').textContent = `$${data.current_price.toFixed(2)}`;
        document.getElementById('res-expiry').textContent = data.expiry_date;
        document.getElementById('res-max-pain').textContent = `$${data.max_pain_price.toFixed(2)}`;
        
        const disparityEl = document.getElementById('res-disparity');
        const drate = data.disparity_rate;
        disparityEl.textContent = `${drate > 0 ? '+' : ''}${drate.toFixed(2)}%`;
        disparityEl.className = 'value badge';
        if (drate > 0) disparityEl.classList.add('badge-positive');
        else if (drate < 0) disparityEl.classList.add('badge-negative');
        else disparityEl.classList.add('badge-neutral');

        // 3. PCR Tab
        updatePCR(data.pcr_value);

        // 4. IV Tab
        document.getElementById('res-iv-value').textContent = `${data.atm_iv.toFixed(2)}%`;

        // 5. Chart Tab
        renderChart(data.chart_data);

        // Show Result
        loadingDiv.classList.add('hidden');
        resultCard.classList.remove('hidden');

    } catch (err) {
        loadingDiv.classList.add('hidden');
        errorMsg.textContent = err.message;
        errorMsg.classList.remove('hidden');
    }
}

// Events
form.addEventListener('submit', function(e) {
    e.preventDefault();
    const ticker = tickerInput.value.trim();
    if (!ticker) return;
    
    // reset expiry when new search
    fetchData(ticker, ''); 
});

expirySelect.addEventListener('change', function(e) {
    const ticker = document.getElementById('res-ticker').textContent;
    const selectedExpiry = e.target.value;
    fetchData(ticker, selectedExpiry);
});

// Tab Switching
tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        // Remove active from all
        tabBtns.forEach(b => {
            b.classList.remove('active');
            b.style.background = 'transparent';
            b.style.borderBottom = '2px solid transparent';
            b.style.color = 'var(--text-secondary)';
        });
        tabContents.forEach(c => c.classList.add('hidden'));

        // Add active to clicked
        btn.classList.add('active');
        btn.style.color = '#fff';
        btn.style.borderBottom = '2px solid var(--acc-color-1)';
        btn.style.background = 'rgba(59, 130, 246, 0.05)';
        
        const targetId = btn.getAttribute('data-tab');
        document.getElementById(targetId).classList.remove('hidden');
    });
});
