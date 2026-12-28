Polish National Parks & Hiking Geoportal

An interactive geospatial platform for exploring Polish national parks, discovering hiking trails, understanding terrain elevation, and planning outdoor trips using public transportation.

Built with React, TypeScript, Vite, and Leaflet.

Project Overview

The project aims to create a thematic geoportal focused on outdoor recreation and hiking in Poland.

Its primary purpose is to help users explore natural areas, understand geographical conditions, discover hiking opportunities, and plan trips efficiently.

The initial scope covers all 23 Polish national parks, with plans to expand the platform to other recreational areas.

Main Features

* Interactive map based on Leaflet.
* Geographical boundaries of Polish national parks.
* Multiple raster basemaps using WMS, WMTS, or TMS services.
* GeoJSON vector data with custom styling.
* Interactive feature popups and tooltips.
* Hiking trail visualization and route information.
* 3D terrain visualization and elevation profiles.
* Nearby railway stations and railway connections.
* Route planning and outdoor trip preparation.

Project Goals

1. National Parks Exploration

* Display all Polish national parks.
* Visualize park boundaries and geographical features.
* Provide information about individual parks.
* Support additional recreational areas in future releases.

2. Hiking Trails

* Display hiking trails on the map.
* Present route distance and estimated duration.
* Provide difficulty classifications.
* Calculate elevation gain and loss.
* Support route filtering and comparison.

3. Terrain Visualization

* Visualize terrain in 3D.
* Display elevation changes.
* Provide elevation profiles for hiking routes.
* Help users understand terrain difficulty and geographical conditions.

4. Railway Connectivity

* Display nearby railway stations.
* Identify railway connections to national parks.
* Provide geographical distance information.
* Support planning trips using public transportation.

Technology Stack

Technology	Purpose
React	User interface
TypeScript	Type safety
Vite	Development and build tooling
Leaflet	Interactive mapping
React-Leaflet	React integration with Leaflet
GeoJSON	Vector geographical data
WMS / WMTS / TMS	Raster map services
Git	Version control
GitHub	Source code hosting
GitHub Pages	Static website deployment

Additional libraries and Leaflet plugins may be introduced when required.

Architecture

The project follows Clean Architecture principles with a focus on separation of concerns, maintainability, and extensibility.

Main architectural layers:

* Domain — geographical entities and business rules.
* Application — use cases and application workflows.
* Infrastructure — external data sources, APIs, and geospatial services.
* Presentation — React interface and Leaflet map components.

The architecture is designed to keep geographical business logic independent of UI frameworks and external providers.

Data Sources

The application is intended to integrate geographical information from reliable and documented sources.

Potential data categories:

* Polish national parks and protected areas.
* Hiking trails and recreational routes.
* Digital elevation models and terrain data.
* Orthophotomaps and topographic maps.
* Railway infrastructure and stations.

All external data sources must be evaluated for availability, accuracy, licensing, and attribution requirements before integration.

Railway infrastructure and station locations are included as compressed GeoJSON in `public/data/`. Track geometries come from the supplied railway GeoJSON and are clipped to Poland's state boundary. Station and stop locations come from the supplied `stations.geojson`; inactive and historic points are omitted. The source features include OpenStreetMap IDs and are credited to [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the ODbL.

The use of data from mapa-turystyczna.pl is subject to verification of its API availability and licensing conditions.

Development Roadmap

Phase 1 — University Assignment MVP

* Configure the React + TypeScript project.
* Integrate Leaflet and React-Leaflet.
* Display an interactive map of Poland.
* Add all Polish national parks using GeoJSON.
* Implement custom vector styling.
* Add interactive popups or tooltips.
* Integrate at least two raster basemap services.
* Implement Leaflet Layer Control.
* Integrate an additional Leaflet plugin.
* Deploy the application using GitHub Pages.

Phase 2 — Hiking Trails

* Identify suitable hiking trail data sources.
* Display hiking trails.
* Implement route information panels.
* Calculate route distances.
* Estimate hiking durations.
* Introduce difficulty classifications.

Phase 3 — Terrain and Elevation

* Identify suitable elevation data sources.
* Implement 3D terrain visualization.
* Display elevation profiles.
* Calculate elevation gain and loss.
* Improve terrain analysis.

Phase 4 — Railway Connectivity

* Integrate railway infrastructure data.
* Display nearby railway stations.
* Identify connections to national parks.
* Calculate distances between stations and destinations.

Phase 5 — Recreational Areas Expansion

* Add landscape parks.
* Add nature reserves.
* Add forests and other recreational destinations.
* Introduce more advanced trip-planning functionality.

Getting Started

Prerequisites

* Node.js
* npm
* Git

Installation

Clone the repository:

git clone git@github.com:AlesKrot/leaflet-map.git

Navigate to the project directory:

cd leaflet-map

Install dependencies:

npm install

Start the development server:

npm run dev

Production Build

Create a production build:

npm run build

Preview the production build locally:

npm run preview

Deployment

The application is intended to be deployed as a static website using GitHub Pages.

Deployment will be automated using GitHub Actions.

University Assignment

This project is also developed as part of a university assignment.

The implementation must satisfy the following requirements:

* A thematic geoportal based on Leaflet.
* At least two raster background layers using TMS, WMS, or WMTS.
* GeoJSON vector data with custom styling.
* Popups or tooltips displaying feature attributes.
* Leaflet Layer Control.
* At least one additional Leaflet plugin.
* Publication through GitHub Pages.

Documentation

* Leaflet Documentation
* React-Leaflet Documentation
* Vite Documentation
* GUGiK Spatial Data Services Documentation

Project Status

Status: interactive UI foundation implemented.

Implemented in this milestone:

* React-Leaflet map centered on a Poland overview.
* OpenStreetMap and OpenTopoMap raster basemaps with visible attribution and a layer switcher.
* Switchable railway-line and station layers; station names appear on hover.
* Leaflet fullscreen control plugin.
* Responsive park directory with search and park-detail/route-detail states.
* Static registry of the 23 national parks. Tatra route names are interface examples; route statistics are intentionally blank.

Still to integrate:

* Landscape-park GeoJSON: the provided `parki_krajobrazowe.geojson` duplicates the supplied national-park geometries and contains no landscape-park names, so it is not shown as landscape parks.
* Real trail geometry, route statistics and elevation profiles.
* Timetable search, train options and ticket prices.
* A supported 3D terrain implementation and GitHub Pages deployment workflow.

OpenStreetMap's public tile service is best-effort and has a usage policy; do not bulk-download tiles. OpenTopoMap requires its own attribution and CC-BY-SA notice. Review each provider's terms before production traffic.

Licence

The code is under the MIT licence (see LICENSE). The data has its own terms: OpenStreetMap data is under ODbL, Wikipedia texts and their translations are under CC BY-SA 4.0, and protected area boundaries come from GDOŚ.
