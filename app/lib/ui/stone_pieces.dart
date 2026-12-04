import 'dart:math';

import 'package:flutter/material.dart';

import '../chess/position.dart';

/// Carved stone pieces, drawn as vector silhouettes (no fonts involved) with cylindrical
/// shading: pale marble for white, obsidian for black.
///
/// Coordinates are in "piece units": x from -0.5 to 0.5 around the centre, y = 0 at the bottom
/// of the base and growing upwards (up to about 1.2 for the king).

// The set is the printable set (3d-prints/src/pieces.scad) seen from the side: each piece is
// its turned half-profile in millimetres, mirrored into a silhouette, with the parts that
// aren't turned (balls, the mitre, crown, cross and horse's head) added or cut on top. The
// printed pieces are slender; on a flat board they read better a little broader, so x is
// widened by [_widen].
typedef _Pt = (double, double, bool);
const _c = true;
const _mmY = 1 / 42.5; // the king's 51 mm stands 1.2 units tall
const _widen = 1.3;
const _mmX = _mmY * _widen;

// The shared base (radius 10 mm, a chamfered plinth 5 mm high) and a turned part above it.
const _base = [(10.0, 0.0), (10.0, 1.4), (9.2, 2.4), (8.8, 5.0)];
List<_Pt> _turned(List<(double, double)> turned) => [
      for (final (r, y) in _base) (r * _mmX, y * _mmY, _c),
      for (final (r, y) in turned) (r * _mmX, (y + 5) * _mmY, _c),
    ];

final _profiles = <int, List<_Pt>>{
  pawn: _turned([(7.5, 0), (6, 2), (4, 4), (3.2, 12), (5, 13), (5, 14), (3.5, 15)]),
  rook: _turned([(8, 0), (6.5, 2), (5.5, 6), (5.2, 18), (7, 20), (7, 27)]),
  bishop: _turned([(8, 0), (6.5, 2), (4.5, 5), (3.5, 18), (5.5, 19.5), (5.5, 20.5), (3.8, 21.5)]),
  queen: _turned([(8.5, 0), (7, 2), (5, 5), (3.8, 22), (6, 24), (6, 25), (4.2, 26), (6.2, 33), (6.6, 36)]),
  king: _turned([(8.5, 0), (7, 2), (5, 5), (4, 24), (6.2, 26), (6.2, 27), (4.4, 28), (6.4, 35), (5, 37)]),
  knight: _turned([(8, 0), (6.5, 2), (5.5, 5), (5.5, 6)]),
};

// The knight's head, facing left, as printed (a 9 mm slab standing on the pedestal at 10 mm).
const _horse = [
  (-6.0, 0.0), (6.0, 0.0), (5.5, 6.0), (4.0, 14.0), (3.0, 20.0), (1.0, 26.0), (-2.0, 28.0), (-4.0, 27.0),
  (-9.0, 21.0), (-10.0, 18.0), (-8.0, 16.5), (-4.0, 18.5), (-2.0, 16.0), (-5.0, 9.0), (-6.0, 4.0),
];

/// A smooth closed outline through [pts] (y up; the path is drawn with y down).
Path _smooth(List<_Pt> pts) {
  final n = pts.length;
  (double, double) tan(int i) {
    final (_, _, corner) = pts[i];
    if (corner) return (0, 0);
    final a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    return ((b.$1 - a.$1) / 2, (b.$2 - a.$2) / 2);
  }

  final p = Path()..moveTo(pts[0].$1, -pts[0].$2);
  for (var i = 0; i < n; i++) {
    final p0 = pts[i], p1 = pts[(i + 1) % n];
    final t0 = tan(i), t1 = tan((i + 1) % n);
    p.cubicTo(p0.$1 + t0.$1 / 3, -(p0.$2 + t0.$2 / 3), p1.$1 - t1.$1 / 3, -(p1.$2 - t1.$2 / 3), p1.$1, -p1.$2);
  }
  return p..close();
}

/// The profile mirrored into a whole outline, with the top centre joining the two halves.
Path _lathe(List<_Pt> prof, {bool flatTop = false}) => _smooth([
      for (final (r, y, c) in prof) (-r, y, c),
      (0, prof.last.$2, flatTop),
      for (final (r, y, c) in prof.reversed) (r, y, c),
    ]);

// Shapes given in millimetres.
Path _ellipseMm(double x, double y, double rx, double ry) => _oval(x * _mmX, y * _mmY, rx * _mmX, ry * _mmY);
Path _polyMm(List<(double, double)> pts) => _poly([for (final (x, y) in pts) (x * _mmX, y * _mmY)]);
Path _oval(double x, double y, double rx, double ry) => Path()..addOval(Rect.fromCenter(center: Offset(x, -y), width: rx * 2, height: ry * 2));
Path _poly(List<(double, double)> pts) => Path()..addPolygon([for (final (x, y) in pts) Offset(x, -y)], true);

final Map<int, Path> _paths = {};

Path stonePath(int type) => _paths.putIfAbsent(type, () {
      Path add(Path a, Path b) => Path.combine(PathOperation.union, a, b);
      Path cut(Path a, Path b) => Path.combine(PathOperation.difference, a, b);
      final base = _lathe(_profiles[type]!, flatTop: true);
      switch (type) {
        case pawn:
          return add(base, _ellipseMm(0, 25, 5, 5));
        case rook:
          // the battlements: two slots across the top of the tower
          var p = base;
          for (final x in const [-3.6, 3.6]) {
            p = cut(p, _polyMm([(x - 1.3, 29), (x + 1.3, 29), (x + 1.3, 33), (x - 1.3, 33)]));
          }
          return p;
        case bishop:
          // the mitre with its finial, and the slit cut on a 35° slant
          final mitre = add(_ellipseMm(0, 32, 5.2, 5.2 * 1.45), _ellipseMm(0, 40.5, 1.8, 1.8));
          const s = 0.5736, c = 0.8192; // sin, cos 35°
          const x0 = -0.3, y0 = 33.8, len = 11.0, w = 1.6;
          final slit = _polyMm([(x0, y0), (x0 + len * s, y0 + len * c), (x0 + len * s + w * c, y0 + len * c - w * s), (x0 + w * c, y0 - w * s)]);
          return cut(add(base, mitre), slit);
        case queen:
          // the coronet's scallops, and the ball on top
          var p = base;
          for (final x in const [-6.6, -3.3, 0.0, 3.3, 6.6]) {
            p = cut(p, _ellipseMm(x, 39.5 + 1.6, 1.6, 1.6));
          }
          return add(p, _ellipseMm(0, 42, 2.4, 2.4));
        case king:
          // the cross
          return add(add(base, _polyMm(const [(-1.4, 41.5), (1.4, 41.5), (1.4, 51), (-1.4, 51)])),
              _polyMm(const [(-4, 46), (4, 46), (4, 48.6), (-4, 48.6)]));
        case knight:
          var p = add(base, _smooth([for (final (x, y) in _horse) (x * _mmX, (y + 10) * _mmY, _c)]));
          // the mane along the back of the neck, leaning forward
          final mane = Path()
            ..addOval(Rect.fromCenter(center: Offset.zero, width: 2.6 * _mmX, height: 13 * _mmY))
            ..close();
          p = add(p, mane.transform((Matrix4.translationValues(4.5 * _mmX, -22 * _mmY, 0)..multiply(Matrix4.rotationZ(-25 * pi / 180))).storage));
          return cut(p, _ellipseMm(-3.4, 31.2, 0.9, 0.75)); // the eye
      }
      return base;
    });

final _whiteFill = Paint()
  ..shader = const LinearGradient(
    colors: [Color(0xFF8F8372), Color(0xFFF2EBDD), Color(0xFFFFFDF8), Color(0xFFD9CEBB), Color(0xFF7D705F)],
    stops: [0, 0.3, 0.42, 0.68, 1],
  ).createShader(const Rect.fromLTRB(-0.4, -1.2, 0.4, 0));
final _blackFill = Paint()
  ..shader = const LinearGradient(
    colors: [Color(0xFF0B0908), Color(0xFF3E3733), Color(0xFF6B625B), Color(0xFF2A2421), Color(0xFF080606)],
    stops: [0, 0.3, 0.42, 0.68, 1],
  ).createShader(const Rect.fromLTRB(-0.4, -1.2, 0.4, 0));
final _shade = Paint()
  ..shader = const LinearGradient(
    begin: Alignment.bottomCenter,
    end: Alignment.topCenter,
    colors: [Color(0x55000000), Color(0x00000000)],
    stops: [0, 0.35],
  ).createShader(const Rect.fromLTRB(-0.4, -1.2, 0.4, 0));
final _whiteEdge = Paint()
  ..style = PaintingStyle.stroke
  ..strokeWidth = 0.022
  ..strokeJoin = StrokeJoin.round
  ..color = const Color(0xFF4A3D33);
final _blackEdge = Paint()
  ..style = PaintingStyle.stroke
  ..strokeWidth = 0.022
  ..strokeJoin = StrokeJoin.round
  ..color = const Color(0xFF9C8C7A);

/// Paints [piece] standing on [base] (the centre of the bottom of its base), [height] pixels
/// per piece unit, tilted by [lean] radians and stretched taller (> 0) or squashed (< 0) by [stretch].
void paintStonePiece(Canvas canvas, int piece, Offset base, double height, {double lean = 0, double stretch = 0, Color? glow}) {
  final path = stonePath(typeOf(piece));
  final isWhite = colorOf(piece) == white;
  canvas.save();
  canvas.translate(base.dx, base.dy);
  canvas.rotate(lean);
  canvas.scale(height);
  // squash and stretch, keeping the piece's volume roughly the same
  if (stretch != 0) canvas.scale(1 - stretch * 0.5, 1 + stretch);
  if (glow != null) {
    canvas.drawOval(const Rect.fromLTRB(-0.55, -1.0, 0.55, 0.1), Paint()..color = glow..maskFilter = const MaskFilter.blur(BlurStyle.normal, 0.12));
  }
  // Knights are drawn facing left; black's are mirrored so the armies face each other.
  if (typeOf(piece) == knight && !isWhite) canvas.scale(-1, 1);
  canvas.drawPath(path, isWhite ? _whiteFill : _blackFill);
  canvas.drawPath(path, _shade);
  canvas.drawPath(path, isWhite ? _whiteEdge : _blackEdge);
  canvas.restore();
}

/// A single piece as a widget (captured-piece rows, promotion picker, sensor view).
class StonePiece extends StatelessWidget {
  const StonePiece(this.piece, {super.key, required this.size});
  final int piece;
  final double size;
  @override
  Widget build(BuildContext context) => SizedBox(
        width: size * 0.8,
        height: size,
        child: CustomPaint(painter: _OnePiece(piece)),
      );
}

class _OnePiece extends CustomPainter {
  _OnePiece(this.piece);
  final int piece;
  @override
  void paint(Canvas canvas, Size size) {
    final h = size.height / 1.25;
    paintStonePiece(canvas, piece, Offset(size.width / 2, size.height - max(1, size.height * 0.03)), h);
  }

  @override
  bool shouldRepaint(_OnePiece old) => old.piece != piece;
}
