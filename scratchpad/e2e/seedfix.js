(() => {
  const KEY = '__KEY__';
  const st = JSON.parse(localStorage.getItem(KEY));
  const l = st.lessons[0];
  l.tier = 'indepth';
  l.planStart = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  l.fixes = [
    { id: 'reverse-pivot', title: 'Upper body leans toward the target at the top (reverse pivot)', area: 'Body', effort: 'quick', fix: 'Let the chest move over the trail leg as you turn.', drill: 'Make backswings with a club across your shoulders: the trail shoulder should end over the trail heel.', feel: 'Turn behind the ball.' },
    { id: 'short-turn', title: 'Short shoulder turn', area: 'Rotation', effort: 'quick', fix: 'Let the pelvis turn about 45° and keep turning the chest until your back faces the target.', drill: 'Cross-arm turns: hold a club across your chest in posture and turn until the shaft points at the ball line behind you. 10 slow reps before practice.', feel: 'Back to the target, lead shoulder under the chin.' },
    { id: 'lead-arm-top', title: 'Lead arm bends at the top', area: 'Arms & wrists', effort: 'quick', fix: 'Stop the backswing when the lead arm wants to bend.', drill: 'Three-quarter swings holding a towel under the lead armpit; keep the lead arm long without locking it.', feel: 'Push the hands away from the trail shoulder at the top.' },
  ];
  l.later = 2;
  localStorage.setItem(KEY, JSON.stringify(st));
  return l.id;
})()
