#  VMC Buses — Vadodara City Transit

<p align="center">
  **A smarter way to explore Vadodara's public transportation network.**
  <br>
  Find bus routes, plan journeys, calculate fares, explore stops on interactive maps, and make everyday commuting easier.
  <br><br>
  <a href="https://vmc-buses.netlify.app/"><strong>🚀 View Live Project</strong></a>
  &nbsp; | &nbsp;
  <a href="https://github.com/het-codes-ai/VADODARA-CITY-BUSES"><strong>💻 GitHub Repository</strong></a>
</p>

---

##  About the Project

**VMC Buses – Vadodara City Transit** is a responsive web application designed to simplify public transportation in Vadodara, Gujarat.

The platform provides commuters with an easy way to explore Vadodara Municipal Corporation (VMC) City Bus and PM e-Bus services through an interactive journey planner, detailed route information, fare estimation, and map-based navigation.

Instead of manually searching through bus routes and stops, users can find suitable connections between destinations, discover nearby bus stops, and understand their journey before travelling.

###  Project Links

| Resource | Link |
|---|---|
| Live Website | https://vmc-buses.netlify.app/ |
| GitHub Repository | https://github.com/het-codes-ai/VADODARA-CITY-BUSES |

---

##  Key Features

### 1.  Multiple Bus Search Options

Users can explore the transportation network through four different search modes:

- **From → To:** Find buses between a source and destination.
- **Bus Number:** Search for a particular bus route.
- **Route / Stop Search:** Explore routes and individual bus stops.
- **Nearby Places:** Discover nearby locations and relevant bus connectivity.

Additional conveniences include a source-destination swap button and popular journey shortcuts.

### 2.  Smart Journey Planner

- Finds direct buses between selected stops.
- Supports one-transfer journey planning when a direct bus is unavailable.
- Identifies interchange connections between routes.
- Displays suitable journey options to simplify travel planning.

### 3.  Fleet Filtering

Users can filter available buses according to their fleet category:

- All Routes
- PM e-Bus (AC Electric)
- City Non-AC Buses

This makes it easier to explore different types of public transportation.

### 4.  Interactive Route Maps

Explore Vadodara's bus network through an interactive map.

- Built using **Leaflet.js**.
- Uses OpenStreetMap for geographical map data.
- Uses OSRM for road-following route geometry.
- Displays bus stops along selected routes.
- Clickable stop markers with information about connecting buses.
- Option to switch between clean and all-stop labels.
- GPS-based nearby bus stop detection.

### 5.  Distance-Based Fare Calculator

Estimate your journey fare based on the distance between selected stops.

**Fare structure:**

- First 3 km: ₹5
- Every additional 1.5 km: ₹2

The calculator also provides:
- Estimated travel distance.
- Estimated journey time.
- Interactive stop selection.
- Forward and reverse route calculations.

### 6.  GPS-Based Nearby Stop Detection

Find bus stops around your current location.

- Uses browser geolocation functionality.
- Helps identify nearby bus stops.
- Makes discovering accessible boarding points easier.

### 7.  Multilingual Support

The application supports three languages:

- English
- Gujarati (ગુજરાતી)
- Hindi (हिन्दी)

Both the user interface and bus stop names support language switching, making the platform more accessible to local commuters.

### 8.  Light and Dark Themes

Choose between two visual modes:

- Light Theme – A clean daylight interface.
- Dark Theme – A comfortable night-commute interface.

### 9.  NOVA AI Assistant

An integrated AI assistant drawer named **NOVA** provides an additional conversational interface within the application.

### 10.  Responsive Interface

The application is designed to provide a convenient experience across different screen sizes, including desktop and mobile devices.

---

##  Project Data

The application includes a structured transportation dataset:

| Data | Coverage |
|---|---:|
| Bus Routes | 12 |
| Bus Stops | 122 |
| Stop Translations | 126 |

The transportation data is maintained in JSON format for structured access and easier updates.

---
##  Technology Stack

| Technology | Purpose |
|---|---|
| HTML5 | Application structure |
| CSS3 | Styling and responsive UI |
| JavaScript | Application logic and interactivity |
| JSON | Bus routes, stops and translations |
| Leaflet.js | Interactive maps |
| OpenStreetMap | Map data |
| OSRM | Road-following route geometry |
| Browser Geolocation API | Nearby bus stop detection |
| Netlify | Website deployment |
| Git & GitHub | Version control and source code management |

---

##  Project Structure

```text
VADODARA-CITY-BUSES/
│
├── index.html
│   └── Main application structure and UI
│
├── styles.css
│   └── Styling, themes and responsive layouts
│
├── app.js
│   └── Search, journey planning, fare calculation,
│       maps, GPS and NOVA assistant logic
│
├── data.js
│   └── Bundled route data and translations
│
├── routes.json
│   └── Bus route database
│
├── stops.json
│   └── Bus stop database
│
├── translations.json
│   └── Multilingual stop translations
│
└── README.md
    └── Project documentation
```

---

##  Getting Started

You can run this project locally by following these steps.

### 1. Clone the Repository

```bash
git clone https://github.com/het-codes-ai/VADODARA-CITY-BUSES.git
```

### 2. Navigate to the Project Directory

```bash
cd VADODARA-CITY-BUSES
```

### 3. Run the Application

Open `index.html` in your browser.

Alternatively, use the VS Code Live Server extension or run:

```bash
python -m http.server 8000
```

Then visit:

```text
http://localhost:8000
```

**Note:** The bundled transportation data allows the application to work without a build process. Internet access is needed for external map tiles and OSRM routing services. GPS functionality also requires browser permission and a supported secure context.

---

##  Project Objectives

- Simplify public transportation discovery in Vadodara.
- Make bus journey planning easier and more accessible.
- Reduce confusion when selecting bus routes and interchange stops.
- Provide transparent distance-based fare estimation.
- Improve accessibility through multilingual support.
- Present transportation information through interactive maps and a modern interface.

---

##  Future Scope

Potential improvements include:

- Real-time bus location tracking.
- Live estimated arrival times (ETA).
- Push notifications for bus arrivals.
- User accounts and favourite routes.
- Improved route recommendations.
- Additional accessibility features.

---

##  Team & Acknowledgement

Developed as a student project focused on improving the public transportation experience in Vadodara.

We aim to make everyday city commuting simpler, smarter, and more accessible through technology.

---

##  Support the Project

If you find this project interesting or useful, consider giving the repository a ⭐ on GitHub.

**Live Project:** https://vmc-buses.netlify.app/

**Source Code:** https://github.com/het-codes-ai/VADODARA-CITY-BUSES

---

<p>
   Making City Travel Simpler.
</p>
