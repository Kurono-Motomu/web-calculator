import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  EXCHANGE_API_ATTRIBUTION,
  POPULAR_CURRENCIES,
  calculateConversionWithFee,
  getCurrencyMeta,
  getUnitRate,
  sortCurrenciesWithPins,
} from "../utils/currencyApi";
import {
  formatDecimalInputString,
  formatDisplayNumber,
  formatPlainNumber,
} from "../utils/calculator";
import { copyTextToClipboard, formatThaiDateTime } from "../utils/storageAndFiles";

const QUICK_AMOUNTS = ["1", "100", "1000", "10000"];
const FEE_PRESETS = ["0", "1", "2", "2.5", "3"];

export default function CurrencyPanel({
  amountText,
  onAmountChange,
  fromCurrency,
  toCurrency,
  onFromChange,
  onToChange,
  onSwapCurrencies,
  watchlistBase,
  onWatchlistBaseChange,
  pinnedCurrencies = [],
  onTogglePinCurrency,
  feePercent = "0",
  onFeePercentChange,
  ratesState,
  onRefreshRates,
  lastCalcResult,
  onSaveConversionToHistory,
  onInsertConversionToNote,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [watchlistDirection, setWatchlistDirection] = useState("toBase"); // "toBase": 1 foreign = X base
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [copiedMode, setCopiedMode] = useState(null);

  const amountInputRef = useRef(null);
  const pendingCaretRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const rates = ratesState.data?.rates || null;
  const pinnedSet = useMemo(() => new Set(pinnedCurrencies), [pinnedCurrencies]);

  const formattedAmountInput = useMemo(
    () => formatDecimalInputString(amountText),
    [amountText],
  );

  useLayoutEffect(() => {
    if (pendingCaretRef.current !== null && amountInputRef.current) {
      const pos = pendingCaretRef.current;
      amountInputRef.current.setSelectionRange(pos, pos);
      pendingCaretRef.current = null;
    }
  }, [formattedAmountInput]);

  const handleAmountInputChange = (e) => {
    const rawInput = e.target.value;
    const caret = e.target.selectionStart ?? rawInput.length;

    let rawCharsBeforeCaret = 0;
    let seenDotBeforeCaret = false;
    for (let i = 0; i < caret; i += 1) {
      const ch = rawInput[i];
      if (/[0-9]/.test(ch)) {
        rawCharsBeforeCaret += 1;
      } else if (ch === "." && !seenDotBeforeCaret) {
        rawCharsBeforeCaret += 1;
        seenDotBeforeCaret = true;
      }
    }

    let cleaned = "";
    let hasDot = false;
    for (const ch of rawInput) {
      if (/[0-9]/.test(ch)) {
        cleaned += ch;
      } else if (ch === "." && !hasDot) {
        if (cleaned === "") {
          cleaned = "0.";
          rawCharsBeforeCaret += 1;
        } else {
          cleaned += ".";
        }
        hasDot = true;
      }
    }

    const nextFormatted = formatDecimalInputString(cleaned);
    let nextCaret = 0;
    let counted = 0;
    while (nextCaret < nextFormatted.length && counted < rawCharsBeforeCaret) {
      if (/[0-9.]/.test(nextFormatted[nextCaret])) {
        counted += 1;
      }
      nextCaret += 1;
    }

    pendingCaretRef.current = nextCaret;
    onAmountChange(cleaned);
  };

  const handleFeeInputChange = (e) => {
    const val = e.target.value;
    if (val === "") {
      onFeePercentChange("0");
      return;
    }
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return;
    if (num > 100) {
      onFeePercentChange("100");
      return;
    }
    onFeePercentChange(val);
  };

  const { pinnedList, popularList, otherList, allCurrencies } = useMemo(() => {
    const popularCodes = new Set(POPULAR_CURRENCIES.map((c) => c.code));
    if (!rates) {
      const pinned = pinnedCurrencies.map((code) => getCurrencyMeta(code));
      return {
        pinnedList: pinned,
        popularList: POPULAR_CURRENCIES,
        otherList: [],
        allCurrencies: sortCurrenciesWithPins(POPULAR_CURRENCIES, pinnedCurrencies),
      };
    }

    const availableCodes = Object.keys(rates);
    const popular = POPULAR_CURRENCIES.filter((item) => rates[item.code]);
    const others = availableCodes
      .filter((code) => !popularCodes.has(code))
      .sort()
      .map((code) => getCurrencyMeta(code));

    const all = [...popular, ...others];
    const allByCode = new Map(all.map((item) => [item.code, item]));
    const pinned = pinnedCurrencies
      .map((code) => allByCode.get(code))
      .filter(Boolean);

    return {
      pinnedList: pinned,
      popularList: popular,
      otherList: others,
      allCurrencies: all,
    };
  }, [pinnedCurrencies, rates]);

  const numericAmount = useMemo(() => {
    if (!amountText) return 0;
    const parsed = Number(amountText);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : NaN;
  }, [amountText]);

  const conversion = useMemo(() => {
    if (!rates || Number.isNaN(numericAmount)) return null;
    return calculateConversionWithFee({
      amount: numericAmount,
      fromCode: fromCurrency,
      toCode: toCurrency,
      rates,
      feePercent,
    });
  }, [feePercent, fromCurrency, numericAmount, rates, toCurrency]);

  const unitRateReverse = useMemo(() => {
    if (!rates) return null;
    return getUnitRate(toCurrency, fromCurrency, rates);
  }, [rates, fromCurrency, toCurrency]);

  const filteredWatchlist = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let baseList;
    if (pinnedOnly) {
      baseList = pinnedList;
    } else if (q) {
      baseList = allCurrencies;
    } else {
      // Include pinned currencies even if not in default POPULAR_CURRENCIES
      const combinedMap = new Map();
      for (const item of pinnedList) combinedMap.set(item.code, item);
      for (const item of popularList) {
        if (!combinedMap.has(item.code)) combinedMap.set(item.code, item);
      }
      baseList = Array.from(combinedMap.values());
    }

    const filtered = baseList
      .filter((item) => item.code !== watchlistBase)
      .filter((item) => {
        if (!q) return true;
        return (
          item.code.toLowerCase().includes(q) ||
          item.thName.toLowerCase().includes(q) ||
          item.enName.toLowerCase().includes(q)
        );
      });

    return sortCurrenciesWithPins(filtered, pinnedCurrencies);
  }, [
    allCurrencies,
    pinnedCurrencies,
    pinnedList,
    pinnedOnly,
    popularList,
    searchQuery,
    watchlistBase,
  ]);

  const fromMeta = getCurrencyMeta(fromCurrency);
  const toMeta = getCurrencyMeta(toCurrency);
  const hasValidCalcResult =
    lastCalcResult && lastCalcResult !== "Error" && Number(lastCalcResult) >= 0;

  const hasFee = Boolean(conversion && conversion.feePercent > 0);
  const formattedTotal =
    conversion !== null ? formatDisplayNumber(conversion.totalAmount, 4) : "-";
  const plainTotal =
    conversion !== null ? formatPlainNumber(conversion.totalAmount, 4) : "";
  const formattedBase =
    conversion !== null ? formatDisplayNumber(conversion.baseAmount, 4) : "-";
  const formattedFeeAmount =
    conversion !== null ? formatDisplayNumber(conversion.feeAmount, 4) : "0";

  const handleSaveHistory = () => {
    if (!conversion || Number.isNaN(numericAmount)) return;
    const feeSuffix = hasFee ? ` (+${conversion.feePercent}%)` : "";
    const expression = `${formatDisplayNumber(numericAmount, 4)} ${fromCurrency} → ${toCurrency}${feeSuffix}`;
    const resultLabel = `${formattedTotal} ${toCurrency}`;
    onSaveConversionToHistory({
      expression,
      result: resultLabel,
      rawResult: plainTotal,
    });
  };

  const handleSendToNote = () => {
    if (!conversion || Number.isNaN(numericAmount)) return;
    const basePart = `${formatDisplayNumber(numericAmount, 4)} ${fromCurrency} = ${formattedTotal} ${toCurrency}`;
    if (hasFee) {
      onInsertConversionToNote(
        `${basePart} (เรตกลาง ${formattedBase} + ค่าธรรมเนียม ${conversion.feePercent}% = ${formattedFeeAmount} ${toCurrency})`,
      );
      return;
    }
    const rateNote =
      conversion.baseUnitRate !== null
        ? ` (เรต 1 ${fromCurrency} = ${formatDisplayNumber(conversion.baseUnitRate, 4)} ${toCurrency})`
        : "";
    onInsertConversionToNote(`${basePart}${rateNote}`);
  };

  const handleCopyResult = async (mode, text) => {
    if (!text) return;
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedMode(mode);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedMode(null), 1600);
  };

  const renderCurrencyOptions = () => {
    const nonPinnedPopular = popularList.filter((item) => !pinnedSet.has(item.code));
    const nonPinnedOthers = otherList.filter((item) => !pinnedSet.has(item.code));

    return (
      <>
        {pinnedList.length > 0 && (
          <optgroup label="★ ปักหมุดไว้">
            {pinnedList.map((item) => (
              <option key={`pin-${item.code}`} value={item.code}>
                ★ {item.flag} {item.code} — {item.thName}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="สกุลเงินยอดนิยม">
          {nonPinnedPopular.map((item) => (
            <option key={item.code} value={item.code}>
              {item.flag} {item.code} — {item.thName}
            </option>
          ))}
        </optgroup>
        {nonPinnedOthers.length > 0 && (
          <optgroup label="สกุลเงินอื่นๆ ทั่วโลก">
            {nonPinnedOthers.map((item) => (
              <option key={item.code} value={item.code}>
                {item.flag} {item.code} — {item.thName}
              </option>
            ))}
          </optgroup>
        )}
      </>
    );
  };

  const activePinnedCount = pinnedList.filter((item) => item.code !== watchlistBase).length;

  return (
    <div className="currency-panel">
      <div className="currency-converter-box">
        <div className="field-group">
          <div className="field-label-row">
            <label htmlFor="currency-amount-input" className="field-label">
              จำนวนเงินที่ต้องการแปลง
            </label>
            {hasValidCalcResult && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => onAmountChange(String(lastCalcResult))}
              >
                ใช้ผลคิดเลข ({formatDisplayNumber(lastCalcResult, 4)})
              </button>
            )}
          </div>
          <input
            ref={amountInputRef}
            id="currency-amount-input"
            type="text"
            inputMode="decimal"
            className="text-input amount-input"
            value={formattedAmountInput}
            onChange={handleAmountInputChange}
            placeholder="กรอกจำนวนเงิน เช่น 10,000"
          />
          <div className="preset-row">
            {QUICK_AMOUNTS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`preset-pill ${amountText === preset ? "is-active" : ""}`}
                onClick={() => onAmountChange(preset)}
              >
                {Number(preset).toLocaleString("th-TH")}
              </button>
            ))}
          </div>
        </div>

        <div className="currency-pair-row">
          <div className="currency-select-wrap">
            <label htmlFor="from-currency-select" className="field-label">
              จาก ({fromMeta.flag} {fromMeta.code})
            </label>
            <select
              id="from-currency-select"
              className="select-input"
              value={fromCurrency}
              onChange={(e) => onFromChange(e.target.value)}
            >
              {renderCurrencyOptions()}
            </select>
          </div>

          <button
            type="button"
            className="swap-btn"
            onClick={onSwapCurrencies}
            title="สลับสกุลเงิน"
            aria-label="สลับสกุลเงิน"
          >
            ⇄
          </button>

          <div className="currency-select-wrap">
            <label htmlFor="to-currency-select" className="field-label">
              เป็น ({toMeta.flag} {toMeta.code})
            </label>
            <select
              id="to-currency-select"
              className="select-input"
              value={toCurrency}
              onChange={(e) => onToChange(e.target.value)}
            >
              {renderCurrencyOptions()}
            </select>
          </div>
        </div>

        {/* Simulated Fee / FX Spread (+%) */}
        <div className="fee-simulator-box">
          <div className="field-label-row">
            <label htmlFor="currency-fee-input" className="field-label">
              จำลองค่าธรรมเนียม / ส่วนต่างเรต (+%)
            </label>
            <div className="fee-input-wrap">
              <input
                id="currency-fee-input"
                type="number"
                min="0"
                max="100"
                step="0.1"
                inputMode="decimal"
                className="text-input fee-number-input"
                value={feePercent}
                onChange={handleFeeInputChange}
                aria-label="เปอร์เซ็นต์ค่าธรรมเนียม"
              />
              <span className="fee-suffix">%</span>
            </div>
          </div>
          <div className="preset-row">
            {FEE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`preset-pill ${Number(feePercent) === Number(preset) ? "is-active" : ""}`}
                onClick={() => onFeePercentChange(preset)}
              >
                {preset === "0" ? "ไม่บวก (0%)" : `+${preset}%`}
              </button>
            ))}
          </div>
        </div>

        <div className="conversion-result-card" aria-live="polite">
          {ratesState.loading && !rates ? (
            <div className="rate-loading-text">กำลังโหลดอัตราแลกเปลี่ยนรายวัน...</div>
          ) : ratesState.error && !rates ? (
            <div className="rate-error-box">
              <p>ไม่สามารถโหลดอัตราแลกเปลี่ยนได้: {ratesState.error}</p>
              <button type="button" className="chip-btn chip-btn-accent" onClick={onRefreshRates}>
                ลองใหม่
              </button>
            </div>
          ) : (
            <>
              <div className="conversion-equation-row">
                <div className="conversion-equation">
                  {Number.isNaN(numericAmount) ? "0" : formatDisplayNumber(numericAmount, 4)}{" "}
                  {fromMeta.flag} {fromCurrency} =
                </div>
                {hasFee && (
                  <span className="fee-applied-badge">รวม +{conversion.feePercent}%</span>
                )}
              </div>
              <div className="conversion-main-value">
                {formattedTotal} <span className="currency-code-badge">{toCurrency}</span>
              </div>

              {hasFee && (
                <div className="fee-breakdown-line">
                  เรตกลาง {formattedBase} {toCurrency} + ค่าธรรมเนียม ({conversion.feePercent}%){" "}
                  {formattedFeeAmount} {toCurrency}
                </div>
              )}

              {conversion?.baseUnitRate !== null && unitRateReverse !== null && (
                <div className="unit-rates-meta">
                  {hasFee ? (
                    <>
                      <span>
                        เรตรวมค่าธรรมเนียม: 1 {fromCurrency} ={" "}
                        {formatDisplayNumber(conversion.effectiveUnitRate, 4)} {toCurrency}
                      </span>
                      <span>•</span>
                      <span>
                        เรตกลาง: {formatDisplayNumber(conversion.baseUnitRate, 4)} {toCurrency}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        1 {fromCurrency} = {formatDisplayNumber(conversion.baseUnitRate, 4)}{" "}
                        {toCurrency}
                      </span>
                      <span>•</span>
                      <span>
                        1 {toCurrency} = {formatDisplayNumber(unitRateReverse, 4)} {fromCurrency}
                      </span>
                    </>
                  )}
                </div>
              )}

              <div className="quick-result-actions">
                <button
                  type="button"
                  className="chip-btn chip-btn-accent"
                  onClick={handleSaveHistory}
                  disabled={!conversion}
                >
                  + บันทึกลงประวัติ
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={handleSendToNote}
                  disabled={!conversion}
                >
                  + ส่งเข้าโน้ต
                </button>
                {conversion && (
                  <>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => handleCopyResult("comma", formattedTotal)}
                    >
                      {copiedMode === "comma" ? "คัดลอกแล้ว ✓" : `คัดลอก ${formattedTotal}`}
                    </button>
                    {formattedTotal !== plainTotal && (
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => handleCopyResult("plain", plainTotal)}
                      >
                        {copiedMode === "plain" ? "คัดลอกแล้ว ✓" : `คัดลอก ${plainTotal}`}
                      </button>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Multi-country daily watchlist */}
      <div className="watchlist-box">
        <div className="watchlist-header">
          <div>
            <h3 className="subpanel-title">เรตเงินแต่ละประเทศวันนี้</h3>
            <p className="subpanel-subtitle">กด ★ ปักหมุดให้อยู่บนสุด • คลิกแถวเพื่อแปลงทันที</p>
          </div>
          <select
            aria-label="สกุลเงินหลักของตาราง"
            className="select-input select-compact"
            value={watchlistBase}
            onChange={(e) => onWatchlistBaseChange(e.target.value)}
          >
            {popularList.map((item) => (
              <option key={item.code} value={item.code}>
                เทียบ {item.code}
              </option>
            ))}
          </select>
        </div>

        <div className="watchlist-controls">
          <input
            type="search"
            className="text-input search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาประเทศ/สกุลเงิน เช่น USD, เยน, EUR..."
          />
          <button
            type="button"
            className={`chip-btn ${pinnedOnly ? "chip-btn-accent" : ""}`}
            onClick={() => setPinnedOnly((prev) => !prev)}
            title="กรองดูเฉพาะสกุลเงินที่ปักหมุดไว้"
          >
            ★ ({activePinnedCount})
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() =>
              setWatchlistDirection((prev) => (prev === "toBase" ? "fromBase" : "toBase"))
            }
            title="สลับทิศทางการเทียบเรต"
          >
            {watchlistDirection === "toBase"
              ? `1 หน่วย → ${watchlistBase}`
              : `1 ${watchlistBase} → หน่วย`}
          </button>
        </div>

        <div className="watchlist-list" role="list">
          {!rates ? (
            <div className="empty-state-small">ยังไม่มีข้อมูลอัตราแลกเปลี่ยน</div>
          ) : filteredWatchlist.length === 0 ? (
            <div className="empty-state-small">
              {pinnedOnly ? "ยังไม่ได้ปักหมุดสกุลเงินไว้ กด ★ เพื่อปักหมุด" : "ไม่พบสกุลเงินที่ค้นหา"}
            </div>
          ) : (
            filteredWatchlist.slice(0, 40).map((item) => {
              const rateValue =
                watchlistDirection === "toBase"
                  ? getUnitRate(item.code, watchlistBase, rates)
                  : getUnitRate(watchlistBase, item.code, rates);
              const isSelected = item.code === fromCurrency || item.code === toCurrency;
              const isPinned = pinnedSet.has(item.code);

              return (
                <div
                  key={item.code}
                  role="listitem"
                  className={`watchlist-row watchlist-row-pin ${
                    isSelected ? "is-highlighted" : ""
                  }`}
                >
                  <button
                    type="button"
                    className={`pin-btn ${isPinned ? "is-pinned" : ""}`}
                    onClick={() => onTogglePinCurrency(item.code)}
                    aria-label={isPinned ? `เลิกปักหมุด ${item.code}` : `ปักหมุด ${item.code}`}
                    title={isPinned ? "เลิกปักหมุด" : "ปักหมุดไว้บนสุด"}
                  >
                    {isPinned ? "★" : "☆"}
                  </button>

                  <button
                    type="button"
                    className="watchlist-select-btn"
                    onClick={() => {
                      if (watchlistDirection === "toBase") {
                        onFromChange(item.code);
                        onToChange(watchlistBase);
                      } else {
                        onFromChange(watchlistBase);
                        onToChange(item.code);
                      }
                    }}
                  >
                    <div className="watchlist-country">
                      <span className="flag-emoji" aria-hidden="true">
                        {item.flag}
                      </span>
                      <div className="watchlist-names">
                        <span className="currency-code">{item.code}</span>
                        <span className="currency-name">{item.thName}</span>
                      </div>
                    </div>
                    <div className="watchlist-rate">
                      <span className="rate-number">
                        {rateValue !== null ? formatDisplayNumber(rateValue, 4) : "-"}
                      </span>
                      <span className="rate-pair-caption">
                        {watchlistDirection === "toBase"
                          ? `1 ${item.code} = ${watchlistBase}`
                          : `1 ${watchlistBase} = ${item.code}`}
                      </span>
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Required Attribution & Compliance Notice */}
      <footer className="api-compliance-footer">
        <div className="api-freshness-row">
          <div className="api-timestamps">
            <span>
              อัปเดตข้อมูลล่าสุด:{" "}
              {ratesState.data?.timeLastUpdateUnix
                ? formatThaiDateTime(ratesState.data.timeLastUpdateUnix * 1000)
                : "-"}
            </span>
            {ratesState.data?.timeNextUpdateUnix && (
              <span className="muted-line">
                รอบอัปเดตถัดไป: {formatThaiDateTime(ratesState.data.timeNextUpdateUnix * 1000)}
              </span>
            )}
            {ratesState.statusNote && <span className="status-note-text">{ratesState.statusNote}</span>}
          </div>
          <button
            type="button"
            className="chip-btn"
            onClick={onRefreshRates}
            disabled={ratesState.loading}
          >
            {ratesState.loading ? "กำลังเช็ก..." : "เช็กอัปเดต"}
          </button>
        </div>

        <div className="attribution-line">
          <a
            href={EXCHANGE_API_ATTRIBUTION.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {EXCHANGE_API_ATTRIBUTION.label}
          </a>
          <span className="dot-sep">•</span>
          <span>อัตราแลกเปลี่ยนกลางเพื่อการอ้างอิงเท่านั้น ไม่ใช่เรตซื้อ-ขายจริงของธนาคาร</span>
        </div>
      </footer>
    </div>
  );
}
