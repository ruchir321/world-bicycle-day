const SourcesRegistry = {
  "wbd-un": {
    "title": "United Nations Resolution A/RES/72/272",
    "url": "https://www.un.org/en/observances/bicycle-day",
    "publisher": "United Nations General Assembly",
    "date": "April 2018"
  },
  "bikeshare-trips-2025": {
    "title": "Bike Share Toronto 2025 Performance Summary",
    "url": "https://www.toronto.ca/wp-content/uploads/2026/03/96e8-2025-Toronto-Cycling-Year-in-Review-FINAL.pdf",
    "publisher": "Toronto Parking Authority / City of Toronto",
    "date": "March 2026"
  },
  "bikeshare-growth": {
    "title": "Bike Share Toronto Ridership Data",
    "url": "https://open.toronto.ca/dataset/bike-share-toronto-ridership-data/",
    "publisher": "City of Toronto Open Data Portal",
    "date": "Monthly (2015-2025)"
  },
  "bikeshare-gbfs": {
    "title": "Bike Share Toronto GBFS Real-time Feed",
    "url": "https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_information",
    "publisher": "Bike Share Toronto / Lyft",
    "date": "Real-time"
  },
  "parking-ckan": {
    "title": "Street Furniture - Bicycle Parking",
    "url": "https://open.toronto.ca/dataset/street-furniture-bicycle-parking/",
    "publisher": "Transportation Services / Open Data Toronto",
    "date": "Daily Refresh"
  },
  "thefts-ckan": {
    "title": "Bicycle Thefts",
    "url": "https://open.toronto.ca/dataset/bicycle-thefts/",
    "publisher": "Toronto Police Service / Open Data Toronto",
    "date": "Annually Refreshed"
  },
  "cycling-review-2025": {
    "title": "2025 Toronto Cycling Year in Review",
    "url": "https://www.toronto.ca/wp-content/uploads/2026/03/96e8-2025-Toronto-Cycling-Year-in-Review-FINAL.pdf",
    "publisher": "City of Toronto Transportation Services",
    "date": "March 2026"
  },
  "cycling-network-plan": {
    "title": "Cycling Network Plan 2025-2027 Implementation Program",
    "url": "https://www.toronto.ca/city-government/data-research-maps/neighbourhoods-communities/ward-profiles/",
    "publisher": "City of Toronto City Planning / Council",
    "date": "June 2024"
  }
};

function getCitationHtml(key) {
  const source = SourcesRegistry[key];
  if (!source) return "";
  const tooltipText = `${source.publisher} (${source.date}) - Click to view raw dataset`;
  return `<sup class="citation" data-source-key="${key}" title="${tooltipText}"><a href="${source.url}" target="_blank" rel="noopener noreferrer">[src]</a></sup>`;
}
