# KIT CityGML conversion fixtures

The official KIT examples are unrestricted for use. Publications using the examples should attribute the Institute for Automation and Applied Computer Science (IAI), Karlsruhe Institute of Technology (KIT).

The geospatial CI workflow downloads these fixtures into this directory at test time rather than committing the large source archives:

- FZK Haus CityGML 3.0, LoD2, no storeys, boundary surfaces: https://www.citygmlwiki.org/images/6/64/01-FZK-Haus-LoD2-Tex-no-Storey-CG30-V01.zip
- Modellbahnbruecke / KIT Bridge CityGML 2.0, LoD1: https://www.citygmlwiki.org/images/2/2c/Modellbahnbruecke-LoD1-V01.gml

The fixture acquisition script records SHA-256 digests for the downloaded archive, extracted CityGML, and bridge source in `fixture-sha256.txt`. CI uploads this digest record as an artifact. The test workflow validates the CityGML 3.0 fixture directly and upgrades the CityGML 2.0 bridge before converting both to CityJSON 2.0 with the pinned citygml-tools container.

These are test-only reference fixtures, not Posey County or Mount Vernon production data. They must never be presented as local municipal geometry.

The checksum file captures the observed upstream bytes for each CI run; it is not a committed expected-digest allowlist. Treat these as upstream conversion regression fixtures, not as supply-chain-pinned production inputs. Any production ingestion must separately pin the expected digest and add the dataset to the source manifest.
