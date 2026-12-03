// آدرس پایه رابط‌های برنامه‌نویسی سرویس Open-Meteo
const GEOCODING_API_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_API_URL = "https://api.open-meteo.com/v1/forecast";

// مدت اعتبار داده‌های حافظه موقت به میلی‌ثانیه (۳۰ دقیقه)
const CACHE_DURATION_MS = 30 * 60 * 1000;

// کلیدهای ذخیره‌سازی تنظیمات کاربر در حافظه مرورگر
const UNIT_STORAGE_KEY = "weather_unit";
const RECENT_CITIES_KEY = "recent_cities";

// نگاشت یکپارچه کدهای وضعیت هوا مطابق جدول ۱ صورت پروژه
const WEATHER_CODE_MAP = {
  0: { description: "صاف", icon: "☀️" },
  1: { description: "کمی ابری", icon: "⛅" },
  2: { description: "کمی ابری", icon: "⛅" },
  3: { description: "ابری", icon: "☁️" },
  45: { description: "مه", icon: "🌫️" },
  48: { description: "مه", icon: "🌫️" },
  51: { description: "نم‌نم باران", icon: "🌦️" },
  53: { description: "نم‌نم باران", icon: "🌦️" },
  55: { description: "نم‌نم باران", icon: "🌦️" },
  56: { description: "نم‌نم باران", icon: "🌦️" },
  57: { description: "نم‌نم باران", icon: "🌦️" },
  61: { description: "باران", icon: "🌧️" },
  63: { description: "باران", icon: "🌧️" },
  65: { description: "باران", icon: "🌧️" },
  66: { description: "باران", icon: "🌧️" },
  67: { description: "باران", icon: "🌧️" },
  71: { description: "برف", icon: "❄️" },
  73: { description: "برف", icon: "❄️" },
  75: { description: "برف", icon: "❄️" },
  77: { description: "برف", icon: "❄️" },
  80: { description: "رگبار باران", icon: "🌧️" },
  81: { description: "رگبار باران", icon: "🌧️" },
  82: { description: "رگبار باران", icon: "🌧️" },
  85: { description: "رگبار برف", icon: "🌨️" },
  86: { description: "رگبار برف", icon: "🌨️" },
  95: { description: "رعد و برق", icon: "⛈️" },
  96: { description: "رعد و برق", icon: "⛈️" },
  99: { description: "رعد و برق", icon: "⛈️" },
};

// نگهداری وضعیت یکای دما و آخرین اطلاعات نمایش داده‌شده برای تغییر یکا بدون تقاضای جدید
let currentUnit = localStorage.getItem(UNIT_STORAGE_KEY) === "F" ? "F" : "C";
let lastWeatherState = null;

// ارجاع به المان‌های صفحه در HTML
const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchBtn = document.getElementById("search-btn");
const unitToggleBtn = document.getElementById("unit-toggle-btn");
const recentCitiesEl = document.getElementById("recent-cities");
const messageBox = document.getElementById("message-box");
const citySelectionSection = document.getElementById("city-selection-section");
const cityListEl = document.getElementById("city-list");
const currentWeatherSection = document.getElementById("current-weather-section");
const currentCityNameEl = document.getElementById("current-city-name");
const currentCountryNameEl = document.getElementById("current-country-name");
const cacheStatusEl = document.getElementById("cache-status");
const currentIconEl = document.getElementById("current-icon");
const currentDescriptionEl = document.getElementById("current-description");
const currentTempEl = document.getElementById("current-temp");
const currentApparentTempEl = document.getElementById("current-apparent-temp");
const currentHumidityEl = document.getElementById("current-humidity");
const currentWindEl = document.getElementById("current-wind");
const forecastSection = document.getElementById("forecast-section");
const forecastGridEl = document.getElementById("forecast-grid");

// برگرداندن توضیح فارسی و نماد وضعیت هوا از نگاشت یکپارچه بر اساس کد WMO
function getWeatherInfo(code) {
  return WEATHER_CODE_MAP[code] || { description: "نامشخص", icon: "❓" };
}

// تبدیل دمای سلسیوس به یکای انتخاب‌شده کاربر (سلسیوس یا فارنهایت) و قالب‌بندی متن
function formatTemperature(celsiusValue) {
  if (currentUnit === "F") {
    const fahrenheit = (celsiusValue * 9) / 5 + 32;
    return `${fahrenheit.toFixed(1)} °F`;
  }
  return `${celsiusValue.toFixed(1)} °C`;
}

// به‌روزرسانی متن دکمه تغییر یکای دما متناسب با وضعیت فعلی
function updateUnitButtonText() {
  unitToggleBtn.textContent = currentUnit === "C" ? "نمایش با °F" : "نمایش با °C";
}

// محاسبه نام روز هفته به فارسی؛ برای روز اول کلمه «امروز» برگردانده می‌شود
function getPersianDayName(dateStr, index) {
  if (index === 0) {
    return "امروز";
  }
  const safeDate = new Date(`${dateStr}T12:00:00`);
  return safeDate.toLocaleDateString("fa-IR", { weekday: "long" });
}

// نمایش پیام خطا، هشدار یا اطلاع‌رسانی در بخش اختصاصی صفحه
function showMessage(text, type = "info") {
  messageBox.textContent = text;
  messageBox.className = `message-box ${type}`;
}

// پاک کردن و مخفی‌سازی کادر پیام‌های صفحه
function clearMessage() {
  messageBox.textContent = "";
  messageBox.className = "message-box hidden";
}

// ساخت کلید یکتای حافظه موقت بر اساس مختصات جغرافیایی شهر (نه نام تایپ‌شده)
function getCacheKey(lat, lon) {
  return `weather_cache_${Number(lat).toFixed(4)}_${Number(lon).toFixed(4)}`;
}

// خواندن داده ذخیره‌شده شهر از حافظه موقت و بررسی تازگی آن (کمتر از ۳۰ دقیقه)
function getCachedWeather(lat, lon) {
  const raw = localStorage.getItem(getCacheKey(lat, lon));
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw);
    const ageMs = Date.now() - parsed.timestamp;
    const ageMinutes = Math.floor(ageMs / 60000);
    return {
      data: parsed.data,
      timestamp: parsed.timestamp,
      isFresh: ageMs < CACHE_DURATION_MS,
      ageMinutes,
    };
  } catch (error) {
    return null;
  }
}

// ذخیره پاسخ رابط دوم همراه با زمان فعلی در حافظه موقت مرورگر
function saveWeatherToCache(lat, lon, data) {
  const payload = {
    timestamp: Date.now(),
    data,
  };
  localStorage.setItem(getCacheKey(lat, lon), JSON.stringify(payload));
}

// خواندن فهرست ۵ شهر اخیر دیده‌شده از حافظه مرورگر
function getRecentCities() {
  const raw = localStorage.getItem(RECENT_CITIES_KEY);
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

// افزودن شهر جدید به ابتدای فهرست ۵ شهر اخیر بدون تکرار مختصات
function saveRecentCity(city) {
  const currentKey = getCacheKey(city.latitude, city.longitude);
  const existing = getRecentCities();
  const filtered = existing.filter(
    (item) => getCacheKey(item.latitude, item.longitude) !== currentKey
  );

  const citySummary = {
    id: city.id,
    name: city.name,
    country: city.country || "",
    admin1: city.admin1 || "",
    latitude: city.latitude,
    longitude: city.longitude,
  };

  const updated = [citySummary, ...filtered].slice(0, 5);
  localStorage.setItem(RECENT_CITIES_KEY, JSON.stringify(updated));
}

// رندر کردن دکمه‌های ۵ شهر اخیر دیده‌شده در زیر فرم جستجو
function renderRecentCities() {
  const cities = getRecentCities();
  recentCitiesEl.innerHTML = "";

  if (cities.length === 0) {
    recentCitiesEl.classList.add("hidden");
    return;
  }

  recentCitiesEl.classList.remove("hidden");

  const label = document.createElement("span");
  label.className = "recent-label";
  label.textContent = "شهرهای اخیر:";
  recentCitiesEl.appendChild(label);

  cities.forEach((city) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "recent-city-btn";
    btn.textContent = city.name;
    btn.title = [city.admin1, city.country].filter(Boolean).join("، ");
    btn.addEventListener("click", () => handleRecentCityClick(city));
    recentCitiesEl.appendChild(btn);
  });
}

// مدیریت کلیک روی دکمه شهرهای اخیر و نمایش مستقیم وضعیت هوا بدون استفاده از رابط اول
async function handleRecentCityClick(city) {
  cityInput.value = city.name;
  citySelectionSection.classList.add("hidden");
  await loadCityWeather(city);
}

// تغییر وضعیت غیرفعال بودن دکمه جستجو هنگام انتظار برای پاسخ شبکه
function setSearchLoading(isLoading) {
  searchBtn.disabled = isLoading;
  searchBtn.textContent = isLoading ? "در حال دریافت..." : "جستجو";
}

// مخفی کردن بخش‌های نمایش هوا و فهرست انتخاب شهر
function hideWeatherSections() {
  citySelectionSection.classList.add("hidden");
  currentWeatherSection.classList.add("hidden");
  forecastSection.classList.add("hidden");
}

// ارسال درخواست به رابط اول برای جستجوی شهر بر اساس نام واردشده
async function fetchCitySearch(cityName) {
  const url = `${GEOCODING_API_URL}?name=${encodeURIComponent(cityName)}&count=5&language=fa`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`خطای سرور جستجو: ${response.status}`);
  }
  return response.json();
}

// ارسال درخواست به رابط دوم برای دریافت هوای فعلی و پیش‌بینی هفت روز آینده
async function fetchWeatherForecast(lat, lon) {
  const url = `${FORECAST_API_URL}?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`خطای سرور وضعیت هوا: ${response.status}`);
  }
  return response.json();
}

// نمایش فهرست نتایج در صورت یافت شدن بیش از یک شهر با نام مشابه
function renderCityChoices(cities) {
  cityListEl.innerHTML = "";
  currentWeatherSection.classList.add("hidden");
  forecastSection.classList.add("hidden");

  cities.forEach((city) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "city-item-btn";

    const nameSpan = document.createElement("span");
    nameSpan.textContent = city.name;

    const metaSpan = document.createElement("span");
    metaSpan.className = "city-item-meta";
    metaSpan.textContent = [city.admin1, city.country].filter(Boolean).join("، ");

    btn.appendChild(nameSpan);
    btn.appendChild(metaSpan);
    btn.addEventListener("click", () => handleCitySelect(city));

    li.appendChild(btn);
    cityListEl.appendChild(li);
  });

  citySelectionSection.classList.remove("hidden");
}

// مدیریت انتخاب یک شهر از فهرست نتایج جستجو
async function handleCitySelect(city) {
  citySelectionSection.classList.add("hidden");
  await loadCityWeather(city);
}

// به‌روزرسانی نشانگر وضعیت حافظه موقت یا داده قدیمی روی کارت هوای فعلی
function renderCacheStatus(cacheMeta) {
  cacheStatusEl.classList.remove("hidden", "stale");

  if (!cacheMeta || cacheMeta.type === "network") {
    cacheStatusEl.textContent = "";
    cacheStatusEl.classList.add("hidden");
    return;
  }

  if (cacheMeta.type === "stale") {
    cacheStatusEl.textContent = "دادهٔ قدیمی";
    cacheStatusEl.classList.add("stale");
    return;
  }

  if (cacheMeta.ageMinutes === 0) {
    cacheStatusEl.textContent = "داده از حافظهٔ موقت است (کمتر از ۱ دقیقه پیش دریافت شده)";
  } else {
    cacheStatusEl.textContent = `داده از حافظهٔ موقت است (${cacheMeta.ageMinutes} دقیقه پیش دریافت شده)`;
  }
}

// نمایش اطلاعات کارت هوای فعلی و هفت کارت پیش‌بینی روزانه در صفحه
function renderWeather(city, weatherData, cacheMeta) {
  lastWeatherState = { city, weatherData, cacheMeta };

  const current = weatherData.current;
  const units = weatherData.current_units || {};
  const daily = weatherData.daily;

  // پر کردن اطلاعات کارت هوای فعلی
  currentCityNameEl.textContent = city.name;
  currentCountryNameEl.textContent = city.country || "";
  renderCacheStatus(cacheMeta);

  const currentWeatherInfo = getWeatherInfo(current.weather_code);
  currentIconEl.textContent = currentWeatherInfo.icon;
  currentDescriptionEl.textContent = currentWeatherInfo.description;
  currentTempEl.textContent = formatTemperature(current.temperature_2m);
  currentApparentTempEl.textContent = `دمای احساسی: ${formatTemperature(current.apparent_temperature)}`;

  const humidityUnit = units.relative_humidity_2m || "%";
  const windUnit = units.wind_speed_10m || "km/h";
  currentHumidityEl.textContent = `${current.relative_humidity_2m} ${humidityUnit}`;
  currentWindEl.textContent = `${current.wind_speed_10m} ${windUnit}`;

  // تنظیم کلاس روز یا شب فقط از طریق کلاس CSS (بدون تغییر رنگ در جاوااسکریپت)
  currentWeatherSection.classList.remove("day", "night", "hidden");
  currentWeatherSection.classList.add(current.is_day === 1 ? "day" : "night");

  // ساخت هفت کارت پیش‌بینی روزانه بر اساس آرایه‌های بخش daily
  forecastGridEl.innerHTML = "";
  const daysCount = daily.time.length;

  for (let i = 0; i < daysCount; i += 1) {
    const dayCard = document.createElement("article");
    dayCard.className = "forecast-card";

    const dayNameEl = document.createElement("div");
    dayNameEl.className = "forecast-day";
    dayNameEl.textContent = getPersianDayName(daily.time[i], i);

    const dayInfo = getWeatherInfo(daily.weather_code[i]);

    const iconEl = document.createElement("div");
    iconEl.className = "forecast-icon";
    iconEl.textContent = dayInfo.icon;
    iconEl.title = dayInfo.description;

    const descEl = document.createElement("div");
    descEl.className = "forecast-desc";
    descEl.textContent = dayInfo.description;

    const tempsEl = document.createElement("div");
    tempsEl.className = "forecast-temps";

    const maxTempEl = document.createElement("span");
    maxTempEl.className = "temp-max";
    maxTempEl.textContent = formatTemperature(daily.temperature_2m_max[i]);

    const minTempEl = document.createElement("span");
    minTempEl.className = "temp-min";
    minTempEl.textContent = formatTemperature(daily.temperature_2m_min[i]);

    tempsEl.appendChild(maxTempEl);
    tempsEl.appendChild(minTempEl);

    const precipEl = document.createElement("div");
    precipEl.className = "forecast-precip";
    precipEl.textContent = `بارش: ${daily.precipitation_probability_max[i]}٪`;

    dayCard.appendChild(dayNameEl);
    dayCard.appendChild(iconEl);
    dayCard.appendChild(descEl);
    dayCard.appendChild(tempsEl);
    dayCard.appendChild(precipEl);

    forecastGridEl.appendChild(dayCard);
  }

  forecastSection.classList.remove("hidden");
}

// دریافت وضعیت هوای شهر از حافظه موقت یا شبکه همراه با مدیریت خطای اتصال و داده قدیمی
async function loadCityWeather(city) {
  clearMessage();
  const cached = getCachedWeather(city.latitude, city.longitude);

  // اگر داده معتبر کمتر از ۳۰ دقیقه در حافظه موقت باشد، بدون ارسال تقاضا نمایش داده می‌شود
  if (cached && cached.isFresh) {
    renderWeather(city, cached.data, {
      type: "fresh",
      ageMinutes: cached.ageMinutes,
    });
    saveRecentCity(city);
    renderRecentCities();
    return;
  }

  setSearchLoading(true);
  try {
    const weatherData = await fetchWeatherForecast(city.latitude, city.longitude);
    saveWeatherToCache(city.latitude, city.longitude, weatherData);
    renderWeather(city, weatherData, { type: "network" });
    saveRecentCity(city);
    renderRecentCities();
  } catch (error) {
    // در صورت خطای شبکه، اگر داده قدیمی‌تری از همین شهر در حافظه موقت باشد با برچسب داده قدیمی نمایش داده می‌شود
    if (cached && cached.data) {
      showMessage(
        "خطا در برقراری ارتباط با سرویس هواشناسی؛ آخرین اطلاعات ذخیره‌شده نمایش داده می‌شود.",
        "warning"
      );
      renderWeather(city, cached.data, { type: "stale" });
      saveRecentCity(city);
      renderRecentCities();
    } else {
      hideWeatherSections();
      showMessage(
        "امکان دریافت وضعیت هوا وجود ندارد. لطفاً اتصال اینترنت خود را بررسی کنید و دوباره تلاش کنید.",
        "error"
      );
    }
  } finally {
    setSearchLoading(false);
  }
}

// مدیریت ارسال فرم جستجوی شهر و بررسی حالت‌های بدون نتیجه، تک‌نتیجه و چندنتیجه
async function handleSearchSubmit(event) {
  event.preventDefault();
  clearMessage();

  const cityName = cityInput.value.trim();
  if (!cityName) {
    showMessage("لطفاً نام یک شهر را وارد کنید.", "error");
    return;
  }

  setSearchLoading(true);
  try {
    const data = await fetchCitySearch(cityName);

    // نبودن فیلد results یا خالی بودن آن به معنای پیدا نشدن شهر است
    if (!data.results || data.results.length === 0) {
      hideWeatherSections();
      showMessage("شهری با این نام پیدا نشد.", "error");
      return;
    }

    if (data.results.length === 1) {
      citySelectionSection.classList.add("hidden");
      await loadCityWeather(data.results[0]);
    } else {
      renderCityChoices(data.results);
    }
  } catch (error) {
    hideWeatherSections();
    showMessage(
      "در ارتباط با سرویس جستجوی شهر خطا رخ داد. لطفاً اتصال اینترنت را بررسی کنید.",
      "error"
    );
  } finally {
    setSearchLoading(false);
  }
}

// تغییر یکای دما بین سلسیوس و فارنهایت بدون ارسال تقاضای جدید و ذخیره انتخاب کاربر
function handleUnitToggle() {
  currentUnit = currentUnit === "C" ? "F" : "C";
  localStorage.setItem(UNIT_STORAGE_KEY, currentUnit);
  updateUnitButtonText();

  if (lastWeatherState) {
    renderWeather(
      lastWeatherState.city,
      lastWeatherState.weatherData,
      lastWeatherState.cacheMeta
    );
  }
}

// راه‌اندازی اولیه صفحه، تنظیم رویدادها و بارگذاری شهرهای اخیر هنگام باز شدن وبگاه
function initApp() {
  updateUnitButtonText();
  renderRecentCities();

  searchForm.addEventListener("submit", handleSearchSubmit);
  unitToggleBtn.addEventListener("click", handleUnitToggle);
}

// اجرای برنامه پس از بارگذاری اسکریپت
initApp();