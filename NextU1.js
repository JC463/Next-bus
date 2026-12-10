// ============================================================
// NEXT BUS - CONFIGURATION
// ============================================================

// TransportAPI credentials
const APP_ID = Keychain.get("TRANSPORT_API_ID");
const APP_KEY = Keychain.get("TRANSPORT_API_KEY");

// Bus stop ATCO code
const STOP_CODE = "0180BAA01356";

// Bus route (change this to U3, etc.)
const BUS_ROUTE = "U1";

// Optional: Filter by destination.
// Leave empty to include all directions.
const DESTINATION_FILTER = "";

// Number of upcoming buses to display
const NUMBER_OF_BUSES = 3;

// ============================================================
// API CONFIGURATION
// ============================================================

const API_URL =
    `https://transportapi.com/v3/uk/bus/stop/${STOP_CODE}/live.json`;

const url = API_URL +
    `?app_id=${encodeURIComponent(APP_ID)}` +
    `&app_key=${encodeURIComponent(APP_KEY)}`;

// ============================================================
// HELPER FUNCTIONS
// ============================================================

// Convert a date and time into a JavaScript Date object
function parseDepartureDate(date, time) {

    if (!date || !time) return null;

    const match = time.match(/^(\d{1,2}):(\d{2})/);

    if (!match) return null;

    const hours = Number(match[1]);
    const minutes = Number(match[2]);

    const [year, month, day] = date.split("-").map(Number);

    return new Date(
        year,
        month - 1,
        day,
        hours,
        minutes,
        0
    );
}


// Get the departure time from an API departure object
function getDepartureTime(bus) {

    // Prefer the live predicted departure
    const date = bus.expected_departure_date || bus.date;

    const time =
        bus.expected_departure_time ||
        bus.best_departure_estimate ||
        bus.aimed_departure_time;

    return parseDepartureDate(date, time);
}


// Format a date as HH:MM
function formatTime(date) {

    return date.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
    });

}


// Calculate minutes until departure
function minutesUntil(date) {

    const difference = date.getTime() - Date.now();

    return Math.ceil(difference / 60000);

}


// Determine whether the departure uses live information
function isLivePrediction(bus) {

    return Boolean(
        bus.expected_departure_time
    );

}


// ============================================================
// GET BUS DATA
// ============================================================

async function getBusData() {

    const request = new Request(url);

    request.method = "GET";
    request.timeoutInterval = 20;

    const data = await request.loadJSON();

    if (!data.departures) {

        throw new Error(
            "The API response did not contain departure information."
        );

    }

    return data;

}


// ============================================================
// FIND UPCOMING BUSES
// ============================================================

function findBuses(data) {

    const departures = data.departures;

    // Find the requested route
    const routeKey = Object.keys(departures).find(
        key => key.toUpperCase() === BUS_ROUTE.toUpperCase()
    );

    if (!routeKey) {

        throw new Error(
            `No ${BUS_ROUTE} services found at ${data.name}.`
        );

    }

    const buses = departures[routeKey];

    const now = new Date();

    // Process each departure
    let results = buses.map(bus => {

        const departureTime = getDepartureTime(bus);

        if (!departureTime) return null;

        const minutes = minutesUntil(departureTime);

        return {
            route: bus.line,
            destination: bus.direction,
            operator: bus.operator_name,
            departureTime: departureTime,
            minutes: minutes,
            live: isLivePrediction(bus),
            source: bus.source
        };

    });

    // Remove invalid and departed buses
    results = results.filter(bus =>
        bus !== null &&
        bus.departureTime > now
    );

    // Optional destination filtering
    if (DESTINATION_FILTER) {

        results = results.filter(bus =>
            bus.destination.toLowerCase().includes(
                DESTINATION_FILTER.toLowerCase()
            )
        );

    }

    // Sort by departure time
    results.sort((a, b) =>
        a.departureTime - b.departureTime
    );

    return results.slice(0, NUMBER_OF_BUSES);

}


// ============================================================
// GENERATE RESPONSE
// ============================================================

function generateResponse(buses, stopName) {

    if (buses.length === 0) {

        return `There are no more ${BUS_ROUTE} buses showing at ${stopName}.`;

    }

    const nextBus = buses[0];

    let response;

    if (nextBus.minutes <= 0) {

        response = `The next ${BUS_ROUTE} is due now.`;

    } else if (nextBus.minutes === 1) {

        response = `The next ${BUS_ROUTE} is in 1 minute.`;

    } else {

        response = `The next ${BUS_ROUTE} to ${nextBus.destination} is in ${nextBus.minutes} minutes.`;

    }

    // Indicate whether the information is live
    if (nextBus.live) {

        response += " This is a live prediction.";

    } else {

        response += " This is based on the scheduled timetable, not a live prediction.";

    }

    // Include subsequent buses
    if (buses.length > 1) {

        const following = buses.slice(1);

        const times = following.map(bus =>
            `${bus.minutes} minutes`
        );

        response += ` The following buses are in ${times.join(" and ")}.`;

    }

    return response;

}


// ============================================================
// DISPLAY RESULTS
// ============================================================

async function displayResults(buses, response, stopName) {

    const table = new UITable();

    table.showSeparators = true;

    // Header
    const header = new UITableRow();

    header.isHeader = true;

    header.addText(BUS_ROUTE, stopName);

    table.addRow(header);

    // Bus departures
    for (const bus of buses) {

        const row = new UITableRow();

        const time = formatTime(bus.departureTime);

        const status = bus.live ? "LIVE" : "TIMETABLE";

        row.addText(
            `${time} - ${bus.minutes} min`,
            `${bus.destination} | ${status}`
        );

        table.addRow(row);

    }

    // Display table
    await table.present();

}


// ============================================================
// MAIN PROGRAM
// ============================================================

async function main() {

    try {

        // Retrieve API data
        const data = await getBusData();

        // Find matching buses
        const buses = findBuses(data);

        // Generate spoken response
        const response = generateResponse(
            buses,
            data.name || "your bus stop"
        );

        // Return result to Apple Shortcuts
        Script.setShortcutOutput(response);

        // Display results when running directly in Scriptable
        if (config.runsInApp) {

            await displayResults(
                buses,
                response,
                data.name
            );

        }

    } catch (error) {

        const message = `Unable to retrieve bus information. ${error.message}`;

        Script.setShortcutOutput(message);

        if (config.runsInApp) {

            const alert = new Alert();

            alert.title = "Bus Tracker Error";
            alert.message = message;

            alert.addAction("OK");

            await alert.present();

        }

    }

    Script.complete();

}


// Run program
await main();