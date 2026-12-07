const theme = new URLSearchParams(location.search).get("theme");
try {
	if (theme === "light" || theme === "dark") localStorage.setItem("theme", theme);
} catch {}
