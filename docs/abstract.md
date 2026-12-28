# CivicFlow
## Garbage clearance prioritisation and shift planning for Kanpur and Saharanpur

Draft for review | 29 December 2026 handoff | Field photographs and figures pending

### Problem

Sanitation crews may face more reported garbage heaps than one vehicle can clear during a shift. Choosing the next stop requires balancing the size of a heap, how long it has remained uncleared, observed standing water, and its surroundings. A list of locations alone does not explain which sites deserve attention first or which combination can fit into a practical trip. Visiting heaps only in order of proximity can leave higher-priority sites pending, while following a priority list alone can create an impractical route.

CivicFlow addresses this operational decision for selected areas of Kanpur and Saharanpur. Its prototype covers Govind Nagar in Kanpur and the old-city and station area in Saharanpur. The project connects a photographed report to an explainable clearance priority and a route for a single vehicle. Local observations are needed to assess whether the reporting and detection workflow suits these streets.

The planned Saharanpur collection will include garbage heaps and clean streets. Heap photographs will document the nearest landmark, observed standing water, and the duration reported by local residents, with unknown values recorded explicitly. Clean-street images will help identify false alarms. These are planned evaluation inputs; collection and evaluation results are not yet available.

> PHOTO PLACEHOLDER: Insert Saharanpur heap and clean-street photographs, with photo IDs, landmarks, capture dates, and factual captions. Add a short observation based on the actual field log.

> CITY FIGURES PLACEHOLDER: Insert verified Kanpur and Saharanpur figures only with source links, dates, and geographic scope.

### Solution

The workflow is report → confirm → rank → plan route → mark cleared. A crew member photographs a suspected heap, reviews the detector's suggestion, and confirms the report. The report records location and the observations needed for prioritisation. Human confirmation is part of the workflow because visual detection can mistake other objects for garbage or miss a heap.

Confirmed heaps receive an interpretable score. The planner then selects a feasible set of stops and their visiting order within a distance limit and the vehicle's configured capacity. It shows a street-based route and explains why some heaps were skipped. After clearance, the crew can mark a heap cleared and provide an after photograph. This links evidence, scheduling, and completion in one workflow.

<!-- PAGE BREAK -->

### How it works

Garbage detection runs in the phone's browser using an ONNX model through ONNX Runtime Web. The detector supports identification; a person confirms the heap and supplies contextual observations. Location connects the report to the city map. Nearby repeat reports can be merged to reduce duplicate entries for the same heap. The current interface stores reports on the reporting device; connecting it to the shared-report server remains an integration step.

The ranking combines heap size, days uncleared, observed standing water, proximity to a mapped drain, and proximity to sensitive places such as schools or hospitals. The default weights assign up to 30 points each to size and standing water, 20 to age, and 10 each to drain proximity and sensitive-location proximity. Age contribution saturates at seven days; proximity thresholds are 100 metres for drains and 150 metres for sensitive places. These are configurable project assumptions, not measured public-health effects or validated municipal policy. The implementation is documented in the [planner source](https://github.com/hrshagarwal/civicflow/blob/main/src/lib/planner.ts).

The route planner uses a street graph derived from OpenStreetMap. It maps the depot and heap locations to graph nodes and calculates shortest-path distances along the available edges. It evaluates subsets and visiting orders among the top 12 ranked heaps, seeking the greatest total priority score within the distance and capacity constraints, including the return to the depot. Equal-scoring options favour the shorter trip. The top-12 limit is an implementation bound: optimality applies to this candidate set and the configured model, not every heap across a city.

Capacity is estimated using rough volume assumptions for the size categories. A distance budget approximates the travel allowance for a shift; it does not by itself model collection time, traffic, or unloading delays. Explanations distinguish heaps excluded by distance, capacity, a better-scoring combination, or the candidate limit. These explanations help a supervisor review the proposed plan and its assumptions before a crew uses it.

> ARCHITECTURE DIAGRAM PLACEHOLDER: Phone camera → browser detector → human confirmation → heap records → scoring → street-graph planner → clearance update. Distinguish current device storage from planned shared storage.

> SCREENSHOTS PLACEHOLDER: Add confirmed-report, ranked-heap, and planned-route screens. Identify any displayed sample data.

Street data attribution: © OpenStreetMap contributors. See [OpenStreetMap copyright and licence](https://www.openstreetmap.org/copyright). Project behaviour and current scope are described in the [repository](https://github.com/hrshagarwal/civicflow) and [team context](https://github.com/hrshagarwal/civicflow/blob/main/docs/CONTEXT.md).

<!-- PAGE BREAK -->

### Impact and users

Sanitation crews are the primary operational users. A proposed stop sequence can help them organise a vehicle's trip, while report photographs and landmarks help them identify the intended sites. Marking clearance creates a record of completed work. The expected benefit is a more consistent connection between observed conditions and daily clearance decisions; this benefit still needs field evaluation.

Ward supervisors can review the score components, adjust priorities, and examine which sites a proposed shift leaves pending. Showing the reasons for omissions makes the distance and capacity tradeoffs visible. Once shared storage is integrated, a common view of reports and clearance status could support coordination between crews and supervisors. This is an intended use, not a claim of municipal deployment.

Residents are intended beneficiaries of more accountable handling of reported heaps. The planned field collection also brings local knowledge into the record, such as a landmark or a resident's estimate of how long waste has remained. Reported duration should remain distinguishable from direct observation. A photograph supports a site record but does not establish the history or cause of accumulation.

Evaluation should measure detection on both heap and clean-street photographs, compare feasible routes under the same constraints, and record whether crews find the suggested stops and explanations useful. The Saharanpur images can provide an initial local check alongside the existing Jaipur and Chennai material. Results should be reported with their sample size and limitations; no accuracy, cost saving, or time saving is claimed in this draft.

### Limits and next steps

The prototype uses selected city areas and labelled sample heaps, and reports currently remain on individual devices. Detection needs local testing, scoring weights need operational review, and volume estimates need calibration. Street-map completeness and the graph's bidirectional representation can affect route suitability; crews must verify access and road restrictions. Distance-constrained routing does not establish that all collection work fits a timed shift.

Next steps are to collect the Saharanpur photographs, review false alarms and missed heaps, integrate shared reporting, and validate routes and collection assumptions with intended users. Insert the supplied diagrams, screenshots, and sourced city figures before final submission. The scope is clearance prioritisation and planning; flood prediction is outside it.

### Prior work

CivicFlow builds on HopperEye, the team's earlier project.
The ranking, route planner, and Uttar Pradesh city data are new contributions.
