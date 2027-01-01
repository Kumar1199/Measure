"""Build lib/bodyModel.json from ANSUR II, the public 2012 US Army body survey.

Needs numpy and pandas. Usage: python scripts/build-body-model.py MALE.csv FEMALE.csv
Data: https://www.openlab.psu.edu/ansur2/ (4,082 men and 1,986 women, measured by hand).
Stores only averages and covariances of log measurements, never anyone's own numbers.
It also prints the error on people left out of the fit, with simulated camera noise.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

COLUMNS = {
    'height': 'stature', 'weight': 'weightkg', 'neck': 'neckcircumference', 'neckBase': 'neckcircumferencebase',
    'chest': 'chestcircumference', 'shoulder': 'biacromialbreadth', 'sleeve': 'sleeveoutseam',
    'shoulderSeam': 'shoulderlength', 'elbowLength': 'shoulderelbowlength', 'bicepFlexed': 'bicepscircumferenceflexed',
    'forearm': 'forearmcircumferenceflexed', 'wrist': 'wristcircumference', 'hand': 'handcircumference',
    'belly': 'waistcircumference', 'hip': 'buttockcircumference', 'thigh': 'thighcircumference',
    'knee': 'lowerthighcircumference', 'calf': 'calfcircumference', 'ankle': 'anklecircumference',
    'heelRound': 'heelanklecircumference', 'acrossBack': 'interscyei', 'napeToWaist': 'waistbacklength',
    'crotchLength': 'crotchlengthomphalion', 'napeHeight': 'cervicaleheight', 'chestHeight': 'chestheight',
    'navelHeight': 'waistheightomphalion', 'waistHeight': 'iliocristaleheight', 'seatHeight': 'buttockheight',
    'crotchHeight': 'crotchheight', 'kneeHeight': 'kneeheightmidpatella', 'ankleHeight': 'lateralmalleolusheight',
}
NOISE = {'height': .005, 'weight': .02, 'chest': .06, 'belly': .06, 'hip': .05, 'shoulder': .06, 'sleeve': .06}
KEYS = list(COLUMNS)


def load(path):
    d = pd.read_csv(path, encoding='latin1')
    d.columns = [c.lower() for c in d.columns]
    d = d[list(COLUMNS.values())].astype(float) / 10  # mm to cm, and 0.1 kg to kg
    d.columns = KEYS
    return np.log(d)


def predict(mu, cov, seen, z):
    i = [KEYS.index(k) for k in seen]
    gain = cov[:, i] @ np.linalg.inv(cov[np.ix_(i, i)] + np.diag([NOISE[k] ** 2 for k in seen]))
    return mu + (z - mu[i]) @ gain.T


men, women = load(sys.argv[1]), load(sys.argv[2])
rng, groups = np.random.default_rng(7), {}
for name, d in (('Men', men), ('Women', women), ('Unisex', pd.concat([men.sample(len(women), random_state=1), women]))):
    x = d.values
    groups[name] = {'mean': np.round(x.mean(0), 5).tolist(), 'cov': [np.round(r[:i + 1], 7).tolist() for i, r in enumerate(np.cov(x.T))]}
    fold, err = rng.integers(0, 5, len(x)), {}
    for label, seen in (('no weight', [k for k in NOISE if k != 'weight']), ('with weight', list(NOISE))):
        out = np.zeros_like(x)
        for f in range(5):
            a, b = x[fold != f], x[fold == f]
            z = b[:, [KEYS.index(k) for k in seen]] + rng.normal(0, [NOISE[k] for k in seen], (len(b), len(seen)))
            out[fold == f] = predict(a.mean(0), np.cov(a.T), seen, z)
        err[label] = np.median(np.abs(np.exp(out) - np.exp(x)), 0)
    print(name, 'typical error in cm on people left out (no weight / with weight)')
    print('  ' + ', '.join(f'{k} {a:.1f}/{b:.1f}' for k, a, b in zip(KEYS, *err.values()) if k not in ('height', 'weight')))

target = Path(__file__).parent.parent / 'lib/bodyModel.json'
target.write_text(json.dumps({'source': 'ANSUR II (2012), US Army, public data', 'keys': KEYS, 'groups': groups}, separators=(',', ':')) + '\n', 'utf-8')
print('wrote', target, target.stat().st_size, 'bytes')
