# Keeping the pay data current

Finds new pay files, loads them, checks them, and replaces the old figures only if every check passes. Runs weekly.

```
apt-get install mdbtools                      # reads Washington's database
pip install -r pipeline/requirements.txt
export PAY_DATA=/path/to/pay-data             # the private data folder, never inside this repository

python3 -m pipeline.run check                 # what is new
python3 -m pipeline.run update --report r.md  # load, check, publish to PAY_DATA
python3 -m pipeline.watch                     # sources with no automatic loader
python3 scripts/build_data.py                 # rebuild public/data
python3 -m unittest discover tests/pipeline
```

`update --try` writes nothing. `update OK` runs one place even if nothing looks new. Exit code 2 means something needs a person.

## What updates by itself

| | Places |
| --- | --- |
| Individual staff records (`places/`) | Pennsylvania, Washington, Oklahoma, North Dakota, Georgia, New Jersey, New York City, Chicago, Cambridge (MA) |
| Medians the state publishes itself (`medians.py`) | New Jersey, New York State |
| Watched, then loaded by hand | every other state source |

Minnesota, DC Public Schools, Howard County (MD), Nashville, Springfield and Worcester (MA), Waukegan, Peoria and 72 other Illinois districts, and three small districts in Wyoming and South Dakota are loaded by hand from prepared files: `python3 -m pipeline.incoming MN DCPS --write` (the codes are in `incoming.py`). The files are made by the scripts in `PAY_DATA/records/incoming/scripts/blank-states/`. Minnesota's site asks automated visitors to come between 00:00 and 12:00 GMT, and the watcher keeps to that. For any source without its own link pattern, the watcher looks for its file name with different numbers in it, so next year's file is noticed.

Wisconsin has a loader, but its server refuses `robots.txt`, so the job doesn't fetch it. Methuen (MA) has no page to watch.

Figures from records and a state's own medians are separate files and each keeps its own school year. A new file for one never removes the other.

## Checks

`checks.py` compares the new load with the figures in use: school year, headcount, districts still present, median, each job's headcount, how complete each detail is, the subject, degree and grade mix, district medians, and base pay against total pay. It then works out 60 random figures again from the records. One failure holds the whole place back and the current figures stay.

If a place is held back, find out why before changing anything. Fix the loader if the layout moved. Loosen a check only if the change is real, and say so in the pull request.

## Rules

- Raw files hold names. They are read in a scratch folder (`PAY_WORK`) that is deleted after each place, and name columns are dropped on reading.
- `teacher-records.parquet` can identify people. It stays in `PAY_DATA`: never in this repository, a build log or an artifact.
- Ask an open data site only for the columns needed.
- If a site refuses, stop. Never try another way in.
- The version being replaced goes to `PAY_DATA/records/previous/`. The last six are kept. To go back, copy the files over and restore `loaded.json` to `PAY_DATA/sources/`.

## Adding a place

Copy a file in `places/`. It needs `find` (newest year and address), `fetch`, `load` (one row per person per job) and `basis` (what the pay is, in a sentence). Add it to `places/__init__.py`, `coverage.csv`, and `RECORDS` in `scripts/build_data.py`.

An update pull request holds only `public/data/`. If it conflicts with another branch, take either side and run `scripts/build_data.py` again.
