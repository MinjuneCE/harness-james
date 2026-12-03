/* viz:engine:start */
const MiniEngine = {
  select(list, n) {
    list.querySelectorAll('[id^="scene-"]').forEach((el) => el.classList.toggle('is-current', el.id === `scene-${n}`));
  },
};
/* viz:engine:end */
