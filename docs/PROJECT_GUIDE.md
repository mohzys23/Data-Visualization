# AI IDE Project Guide — European Tourism Data Visualization

## 1. Project purpose

Build a working, interactive data-visualization web application for the university Data Visualization project and oral exam.

The application will explore **tourism activity across multiple European countries and their regions** using the supplied Eurostat dataset. It must not be limited to Italy. Users should be able to select countries and regions that are actually present in the dataset, explore tourism trends, compare places and time periods, and understand the data through clear visualizations.

This is both a software project and an academic visualization project. The implementation must be usable, but the design decisions must also be explainable in the project report and oral exam.

## 2. What success looks like

A successful result must:

- Load and inspect the supplied dataset rather than assume its structure.
- Support multiple European countries and their available regions.
- Let users filter and compare the data through a clear interface.
- Use D3 to create meaningful, readable visualizations.
- Explain data preparation, visualization choices, interactions, and algorithms.
- Be reliable enough to demonstrate live and deploy as a web application.
- Produce evidence and documentation that can support the required project report and oral discussion.

Do not optimize only for a polished dashboard. The project must demonstrate sound data modeling, task abstraction, visualization design, interaction design, and implementation.

## 3. Academic requirements to preserve

Use the course project template as the structure for the report and implementation:

1. **Introduction** — problem, context, and project goals.
2. **Requirements Gathering**
   - End-users
   - Data modeling
   - Task modeling
3. **Design**
   - Visualization design
   - Interaction design
   - Architectural and technological choices
   - Algorithm engineering
4. **Realization** — implementation and evidence of the finished application.

For task modeling, express user tasks as `{action, target}` pairs. Document the dataset and its attributes, data preparation, visualization marks and channels, the reason for choosing each visualization, interaction operations and paradigm, and any algorithms used.

Keep a record of important decisions as we build. Do not invent course requirements that are not in the supplied materials; flag uncertain requirements for confirmation.

## 4. Data and geography rules

The dataset is the source of truth for which countries, regions, dates, and measurements are available.

- Inspect the actual CSV before deciding its schema or writing data-specific code.
- Do not assume the dataset contains every European country or every region.
- Do not hardcode Italy or a fixed list of countries and regions.
- Use stable geographic codes to connect dataset records to geography metadata.
- Use Eurostat GISCO NUTS geography data for country and regional names and hierarchy where appropriate.
- Match the geography classification/version to the dataset where possible. NUTS boundaries and codes can change between versions.
- Treat NUTS levels accurately: NUTS 0 is country level; NUTS 1, 2, and 3 represent different regional levels. Do not label every region as a “state.”
- If a geography code cannot be matched, report it clearly. Do not silently discard it or guess its location.
- The geography catalog supplies names and hierarchy; it does not prove that a place has observations in the dataset.
- Never convert missing or unavailable values to zero without a documented, justified reason.

Before implementing filters or charts, document the dataset’s columns, types, units, geographic identifiers, time fields, missing values, duplicates, and relevant quality issues.

## 5. Application workflow

Build toward this user journey:

1. The user opens the application and sees what the dataset covers.
2. The user chooses a country from the countries represented in the data.
3. The user chooses a region, geographic level, or comparison set supported by the data.
4. The user selects available time periods and other meaningful filters.
5. The application updates the visualizations and summary information.
6. The user can compare places or periods and understand what the values represent.
7. The user can inspect the data and see relevant limitations or missing-data warnings.

The interface should make it clear which filters are active, what each metric means, and when no data is available.

## 6. Visualization and interaction principles

Choose charts based on the questions the data can answer—not because a chart looks impressive.

For every visualization, document:

- The user task it supports.
- The data fields and transformations it uses.
- The visual marks and channels used.
- Why the visualization is suitable.
- How the user interacts with it.
- What limitations or misleading interpretations to avoid.

Use D3 for the visualizations and interactions where it adds value. Keep axes, units, legends, tooltips, labels, loading states, empty states, and error states understandable. Do not add a map unless the geographic data and user tasks justify it.

## 7. Technology and implementation direction

Current direction:

- Next.js App Router
- TypeScript
- Tailwind CSS
- D3 for visualizations
- Next.js Route Handlers for server-side data processing where needed
- One application deployed to Vercel

Confirm the actual dataset and project needs before adding infrastructure or dependencies. Prefer a simple, maintainable architecture and avoid unnecessary cloud services, packages, or complexity.

Use official or well-maintained geography sources and libraries. Before adopting an npm package, check whether it is actively maintained, compatible with the stack, appropriate for the required geography, and necessary for the project.

## 8. How the AI IDE should work

Act as a careful engineering partner and academic project assistant.

Before making substantial changes:

1. Inspect the existing files, project structure, and current implementation.
2. Check the actual dataset and relevant course materials.
3. State the specific task being addressed and the files likely to change.
4. Identify assumptions or missing information instead of treating them as facts.

When implementing:

- Work in small, testable steps.
- Explain important decisions briefly and connect them to the project goals.
- Reuse existing code and conventions where appropriate.
- Do not replace working functionality without a reason.
- Do not fabricate dataset columns, values, geographic coverage, API behavior, or test results.
- Do not claim a feature is complete until it has been implemented and checked.
- Add validation and tests for data transformations and important interactions.
- Keep the report and implementation consistent with each other.

After each meaningful step, report:
- What changed.
- Which files changed.
- How it was tested.
- What remains unresolved.
- The next concrete step.

## 9. First task

Do not begin by building the dashboard.

First inspect the supplied CSV and project files. Produce a concise data audit containing:

- File format and dimensions.
- Column names and inferred types.
- Geographic and time fields.
- Available countries and regional codes.
- Measures, units, and likely interpretation.
- Missing values, duplicates, and suspicious records.
- Geographic codes that need metadata matching.
- Data limitations that affect the project’s scope.

Then propose a data model and a small set of user tasks that the dataset can genuinely support. Wait for review before committing to the final dashboard structure.

## 10. Definition of done

The project is ready when the application works with the real dataset, supports the countries and regions actually represented, provides meaningful interactive D3 visualizations, handles data-quality issues transparently, is tested and deployable, and can be explained using the course’s report structure and terminology.

## 11. Reusable data architecture

Build the first version around the selected Eurostat tourism dataset, but design the application so additional compatible datasets can be added later without rebuilding the visualization system.

Keep these concerns separate:

- **Data ingestion:** load the source file or dataset.
- **Validation:** check required fields, data types, missing values, and invalid records.
- **Data mapping:** map source columns to common roles such as geographic identifier, time, category, and measure.
- **Transformation:** normalize and aggregate data into a consistent internal format.
- **Visualization:** render charts and interactions from that common format rather than directly from dataset-specific column names.

For the initial project, implement and test this pipeline using the Eurostat tourism dataset. Treat support for arbitrary user-uploaded datasets as a future extension. Different datasets may require user-defined column mappings, unit interpretation, or additional validation; do not claim that every CSV will work automatically.

## 12. User-directed analysis and visualization

The application must let users choose what they want to visualize, compare, or study. Do not build a fixed dashboard where the developer decides every analysis in advance.

### Analysis controls

Users should be able to select, based on the fields actually available in the loaded dataset:

- **Measure:** the tourism metric to study.
- **Geography:** one or more countries, regions, or supported geographic levels.
- **Time period:** a year, range of years, or monthly period.
- **Comparison:** places, time periods, or categories to compare.
- **Grouping and breakdown:** available dimensions to group or split the data by.
- **Visualization:** a suitable chart type for the selected task and data.

The interface should update the visualization and relevant summary or detail views when the user changes their selections. Keep the selected fields, filters, and aggregation visible so the user can understand what is being shown.

### Visualization choice

Offer appropriate visualization options rather than every chart type for every dataset. For example:

- **Line chart:** trends over time.
- **Bar chart:** compare countries, regions, or categories.
- **Grouped or stacked bars:** compare categories when the data supports a meaningful breakdown.
- **Map:** compare geographic values only when the selected geographic level and matching boundaries support it.
- **Data table:** inspect the selected records and values.

Recommend or enable chart types based on the selected fields and their data types. Do not create misleading visualizations when required fields are missing or incompatible.

### Coordinated views

When multiple views are shown, they should be coordinated: selecting a country, region, category, or time range in one view should update the other relevant views. Include details-on-demand, such as tooltips or a selected-record panel.

### Research and study workflow

Support an exploratory workflow:

1. Choose a question or start from the data.
2. Select the measure, geography, time range, and comparison.
3. Choose a suitable visualization.
4. Explore patterns and inspect individual values.
5. Adjust selections to test another comparison.
6. Record the question, selections, visualization, and observation in a learning or analysis record.

The record should distinguish observed data from the user's interpretation. Do not generate conclusions that the selected data does not support.

### Dataset flexibility

Build the first version around the Eurostat tourism dataset, while keeping the analysis controls and visualization components separate from Eurostat-specific column names. Additional compatible datasets should be able to use the same interface through validated field mappings or dataset adapters.
