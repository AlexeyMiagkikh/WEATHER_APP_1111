const $ = (id) => document.getElementById(id);

const el = {
  q: $("q"), cities: $("cities"), go: $("go"), loc: $("loc"), unit: $("unit"),
  place: $("place"), desc: $("desc"), meta: $("meta"), icon: $("icon"),
  temp: $("temp"), list: $("list"), status: $("status"), current: $("current")
};

const WDAY = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const store = {
  get kCity(){ return localStorage.getItem("wx_city") || "Washington"; },
  set kCity(v){ localStorage.setItem("wx_city", v); },
  get unit(){ return localStorage.getItem("wx_unit") || "c"; },
  set unit(v){ localStorage.setItem("wx_unit", v); }
};

const toEmoji = (code, isDay=true) => {
  if (code === 0) return isDay ? "☀️" : "🌙";
  if (code <= 2) return isDay ? "🌤️" : "☁️";
  if (code === 3) return "☁️";
  if (code === 45 || code === 48) return "🌫️";
  if ((code >= 51 && code <= 57) || (code >= 61 && code <= 67)) return "🌧️";
  if (code >= 71 && code <= 77) return "❄️";
  if (code >= 80 && code <= 82) return "🌦️";
  if (code >= 95) return "⛈️";
  return "⛅";
};

const toText = (code) => ({
  0:"clear",1:"mainly clear",2:"partly cloudy",3:"overcast",45:"fog",48:"depositing rime fog",
  51:"light drizzle",53:"drizzle",55:"dense drizzle",61:"light rain",63:"rain",65:"heavy rain",
  71:"light snow",73:"snow",75:"heavy snow",80:"rain showers",81:"showers",82:"violent showers",
  95:"thunderstorm"
}[code] || "weather");

const api = {
  async geocode(name, count=5){
    const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=${count}&language=en&format=json`;
    const r = await fetch(u); if(!r.ok) throw Error("geocode");
    const j = await r.json(); return j.results || [];
  },
  async reverse(lat, lon){
    const u = `https://geocoding-api.open-meteo.com/v1/reverse?latitude=${lat}&longitude=${lon}&count=1&language=en&format=json`;
    const r = await fetch(u); if(!r.ok) return null;
    const j = await r.json(); return (j.results && j.results[0]) || null;
  },
  async forecast(lat, lon, unit){
    const tUnit = unit === "f" ? "fahrenheit" : "celsius";
    const u =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
      `&timezone=auto&forecast_days=5&temperature_unit=${tUnit}`;
    const r = await fetch(u); if(!r.ok) throw Error("forecast");
    return r.json();
  }
};

let tmr = null;
const setStatus = (s) => (el.status.textContent = s);
const setLoading = (v) => el.current.classList.toggle("loading", v);

// ✅ ВАЖНО: показываем только "Country, City"
function optionLabel(p){
  const country = p.country || p.country_code; // Kazakhstan или KZ
  const city = p.name;
  return [country, city].filter(Boolean).join(", ");
}

// ✅ ВАЖНО: если ввели "Kazakhstan, Astana" — берём последний кусок как город
function normalizeCityInput(raw){
  return String(raw || "").split(",").pop().trim();
}

function renderCurrent(place, cur, unit){
  const u = unit === "f" ? "°F" : "°C";
  el.place.textContent = place || "—";
  el.desc.textContent = toText(cur.weather_code);
  el.icon.textContent = toEmoji(cur.weather_code, cur.is_day === 1);
  el.temp.textContent = `${Math.round(cur.temperature_2m)}${u}`;
  el.meta.textContent =
    `Feels ${Math.round(cur.apparent_temperature)}${u} • Hum ${cur.relative_humidity_2m}% • Wind ${Math.round(cur.wind_speed_10m)} km/h`;
}

function renderForecast(daily, unit){
  const u = unit === "f" ? "°F" : "°C";
  const max = daily.temperature_2m_max, min = daily.temperature_2m_min;
  const allMin = Math.min(...min), allMax = Math.max(...max);

  el.list.innerHTML = daily.time.map((iso, i) => {
    const d = new Date(iso);
    const day = WDAY[d.getDay()];
    const dd = String(d.getDate()).padStart(2,"0");
    const mm = String(d.getMonth()+1).padStart(2,"0");
    const pct = ((max[i]-min[i]) / Math.max(1,(allMax-allMin))) * 100;

    return `
      <article class="item">
        <div class="dcol">
          <div class="day">${day}</div>
          <div class="date">${dd}.${mm}</div>
        </div>
        <div class="mid">
          <div class="mini">${toEmoji(daily.weather_code[i])}</div>
          <div class="bar"><div class="fill" style="width:${Math.max(18, pct)}%"></div></div>
        </div>
        <div class="range">${Math.round(min[i])}${u} / ${Math.round(max[i])}${u}</div>
      </article>`;
  }).join("");
}

async function loadByCity(city){
  const query = normalizeCityInput(city); // ✅ фикс
  try{
    setLoading(true); setStatus("Searching…");
    const results = await api.geocode(query, 1);
    if(!results.length) throw Error("notfound");

    const p = results[0];
    const wx = await api.forecast(p.latitude, p.longitude, store.unit);

    // ✅ показываем "Country, City"
    renderCurrent(optionLabel(p), wx.current, store.unit);
    renderForecast(wx.daily, store.unit);

    // ✅ сохраняем в localStorage УЖЕ НОРМАЛЬНЫЙ ВИД
    store.kCity = optionLabel(p);
    setStatus("Done");
  }catch(e){
    setStatus(e.message === "notfound" ? "City not found" : "Network / API error");
  }finally{ setLoading(false); }
}

async function loadByCoords(lat, lon){
  try{
    setLoading(true); setStatus("Locating…");
    const place = await api.reverse(lat, lon);

    const label = place ? optionLabel(place) : `Lat ${lat.toFixed(2)}, Lon ${lon.toFixed(2)}`;
    const wx = await api.forecast(lat, lon, store.unit);

    renderCurrent(label, wx.current, store.unit);
    renderForecast(wx.daily, store.unit);

    if(place) store.kCity = label;
    setStatus("Done");
  }catch{
    setStatus("Location failed / API error");
  }finally{ setLoading(false); }
}

function wireAutocomplete(){
  el.q.addEventListener("input", () => {
    clearTimeout(tmr);
    const v = el.q.value.trim();
    if(v.length < 2) return (el.cities.innerHTML = "");

    tmr = setTimeout(async () => {
      try{
        const r = await api.geocode(v, 5);
        el.cities.innerHTML = r
          .map(p => `<option value="${optionLabel(p)}"></option>`)
          .join("");
      }catch{ /* ignore */ }
    }, 220);
  });
}

function toggleUnit(){
  store.unit = store.unit === "c" ? "f" : "c";
  el.unit.textContent = store.unit === "c" ? "°C" : "°F";
  loadByCity(store.kCity);
}

el.go.addEventListener("click", () => {
  const v = el.q.value.trim() || store.kCity;
  loadByCity(v);
});
el.q.addEventListener("keydown", (e) => e.key === "Enter" && el.go.click());
el.unit.addEventListener("click", toggleUnit);

el.loc.addEventListener("click", () => {
  if(!navigator.geolocation) return setStatus("Geolocation not supported");
  navigator.geolocation.getCurrentPosition(
    (p) => loadByCoords(p.coords.latitude, p.coords.longitude),
    () => setStatus("Permission denied / error"),
    { enableHighAccuracy:true, timeout:8000 }
  );
});

window.addEventListener("DOMContentLoaded", () => {
  el.unit.textContent = store.unit === "c" ? "°C" : "°F";
  el.q.value = store.kCity;
  wireAutocomplete();
  loadByCity(store.kCity);
});
