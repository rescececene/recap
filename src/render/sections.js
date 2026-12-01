// TODO(task-9b): TEMPORARY STUB, replaced at merge by the real section drawing.
export function buildSections(stats, assets, { seed = 0, hideOthers = false } = {}) {
  return [{
    height: 800,
    draw(ctx) {
      ctx.fillStyle = '#f1ead9'; ctx.fillRect(0, 0, 1000, 800);
      ctx.fillStyle = '#1f3d33'; ctx.font = 'bold 56px serif';
      ctx.fillText(`placeholder ${stats.period} ${stats.resceneCount}`, 60, 200);
      ctx.fillText(`seed ${seed} hideOthers ${hideOthers}`, 60, 300);
    },
  }];
}
