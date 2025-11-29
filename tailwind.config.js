/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#7C3AED",
        secondary: "#4F46E5",
        success: "#10B981",
        warning: "#F59E0B",
        danger: "#EF4444"
      },
      fontFamily: {
        display: ["'DM Sans'", "Inter", "system-ui", "sans-serif"],
        body: ["'DM Sans'", "Inter", "system-ui", "sans-serif"]
      }
    }
  },
  plugins: []
};
